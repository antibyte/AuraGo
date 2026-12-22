/* AuraGo chess - visual effects of the capture duels.
 *
 * Blood (droplets, splats, pool), sparks, dust, shock ring, flash, weapon
 * trail, glow, light beam, fire, magic ribbons and the burning away of the
 * victim. The director (chess-3d-duel.js) owns the clock: fire() starts an
 * effect, update() advances everything by duel time, end() removes all of it.
 * Everything is in the space of `group`: x = attacker -> victim, y = up,
 * z = sideways, origin at the victim's square.
 *
 * Units of the event fields: positions, radius and size in metres, speed in
 * m/s, times in duel seconds. amount / rate / intensity are relative (1 is a
 * normal hit); amount and rate above 6 are read as plain counts, speed of
 * 0.95 and more as a factor on the default speed.
 *
 * The building blocks (particles, shaders, surfaces) are in
 * chess-3d-duel-kit.js; without it create() returns null.
 */
(function () {
  'use strict';

  /* The figures stand this far above the board squares (PIECE_LIFT - SQUARE_LIFT). */
  const FIGURE_LIFT = 0.0012;
  /* Decals lie above the square markers and below the figure plane. */
  const DECAL_LIFT = 0.0009;
  const MAX = { drops: 210, decals: 90, sparks: 60, puffs: 56, glow: 200 };
  const SAMPLES = 240;
  const TRAIL_S = 0.12;
  const RIBBONS = 6;
  const RIBBON_SEG = 40;

  /* ---- the effects ------------------------------------------------------- */

  function create(options) {
    const kit = window.ChessDuelKit;
    if (!kit) {
      if (window.console && console.warn) console.warn('chess: duel effects unavailable, chess-3d-duel-kit.js is not loaded');
      return null;
    }
    const { GRAVITY, clamp, smooth, patchBurn, fieldAt } = kit;
    const createBillboards = kit.billboards;
    const createPool = kit.pool;
    const THREE = options.THREE;
    const group = options.group;
    const square = options.square || 0.055;
    const rnd = kit.random(1);
    const noise = kit.noiseTexture(THREE, 128);
    const owned = [noise];
    const own = (x) => { owned.push(x); return x; };
    const V = () => new THREE.Vector3();
    const v1 = V();
    const v2 = V();
    const v3 = V();
    const aim = V();
    const vTmp = V();
    const UP = new THREE.Vector3(0, 1, 0);
    const quat = new THREE.Quaternion();
    const matrix = new THREE.Matrix4();
    const inverse = new THREE.Matrix4();
    const scaleV = V();
    const color = new THREE.Color();
    let ctx = null;
    let floorY = 0;
    let time = 0;
    let victimMeshes = [];
    let warmDummies = [];
    const burnStates = new WeakMap();

    /* blood droplets */
    const dropGeometry = own(new THREE.IcosahedronGeometry(1, 2));
    const dropMaterial = own(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0, emissive: 0x1c0000, envMapIntensity: 1.5 }));
    const dropMesh = new THREE.InstancedMesh(dropGeometry, dropMaterial, MAX.drops);
    dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX.drops; i += 1) dropMesh.setColorAt(i, color.set(0x700808));
    const drops = createPool(MAX.drops);

    const surfaces = kit.surfaces(THREE, noise, own, { decals: MAX.decals });
    const { decalData, decalMesh, shockMaterial, shockMesh, beamMaterial, beamMesh, ribbonShader, ribbonMesh } = surfaces;
    for (let i = 0; i < MAX.decals; i += 1) decalMesh.setColorAt(i, color.set(0x560404));
    const decals = [];
    for (let i = 0; i < MAX.decals; i += 1) decals.push({ x: 0, z: 0, yaw: 0, sx: 0, sz: 0, seed: 0, pool: 0, age: 0, dur: 1, lift: 0 });
    let decalCount = 0;
    let decalNext = 0;

    [dropMesh, decalMesh].forEach((mesh, i) => {
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.count = 0;
      mesh.renderOrder = i ? 1 : 0;
      group.add(mesh);
    });

    const smokes = createBillboards(THREE, MAX.puffs, 'smoke', noise, 6);
    const glows = createBillboards(THREE, MAX.glow, 'glow', noise, 7);
    const sparks = createBillboards(THREE, MAX.sparks, 'spark', noise, 8);
    group.add(smokes.mesh, glows.mesh, sparks.mesh);

    const trailSteps = 36;
    const trail = ribbonMesh(1, trailSteps, ribbonShader(true));
    const magic = ribbonMesh(RIBBONS, RIBBON_SEG, ribbonShader(false));
    [shockMesh, beamMesh, trail.mesh, magic.mesh].forEach((mesh, i) => {
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 2 + i;
      group.add(mesh);
    });

    /* Both lights live in the scene all the time; adding one later would recompile every material. */
    const flashLight = new THREE.PointLight(0xffffff, 0, 0.45, 2);
    const glowLight = new THREE.PointLight(0xffffff, 0, 0.45, 2);
    group.add(flashLight, glowLight);

    /* ---- running emitters (one of each kind is enough) ---- */

    const flash = { on: false, age: 0, dur: 0.1, peak: 0 };
    const shock = { on: false, age: 0, dur: 0.5 };
    const gush = { on: false, age: 0, dur: 0, rate: 0, speed: 0, carry: 0, dir: V(), bone: null };
    const poolGrow = [];
    const fire = { on: false, age: 0, to: 0, from: 0, char: 0, carry: 0, smoke: 0, heat: 0 };
    const magicFx = { on: false, age: 0, from: 0, to: 0, carry: 0, color: new THREE.Color(), centre: V(), k: 0 };
    const beam = { on: false, age: 0, from: 0, to: 0, radius: 0.02, carry: 0, k: 0, color: new THREE.Color() };
    const glow = { on: false, age: 0, from: 0, to: 0, size: 0.02, who: null, bone: null, color: new THREE.Color(), k: 0, at: V() };
    const dissolve = { on: false, age: 0, dur: 1, p: -1, color: new THREE.Color(), done: null };
    const trailRec = { to: 0, on: false, tip: null, base: null, count: 0, head: 0, clock: 0, samples: [] };
    for (let i = 0; i < 64; i += 1) trailRec.samples.push({ t: 0, a: V(), b: V() });

    /* ---- places on the figures ---- */

    const anchors = new Float32Array(SAMPLES * 3);
    const sample = { n: 0, mesh: [], index: new Int32Array(SAMPLES), field: new Float32Array(SAMPLES), fresh: false };

    function toGroup(v) { return v.applyMatrix4(inverse); }

    function refresh() {
      group.updateWorldMatrix(true, false);
      inverse.copy(group.matrixWorld).invert();
    }

    function bonePoint(figure, name, out) {
      const bone = figure && name && figure.bone ? figure.bone(name) : null;
      if (!bone) return null;
      bone.updateWorldMatrix(true, false);
      return toGroup(out.setFromMatrixPosition(bone.matrixWorld));
    }

    function skinnedMeshes(figure) {
      const list = [];
      if (figure && figure.model) figure.model.traverse((n) => { if (n.isMesh) list.push(n); });
      return list;
    }

    function buildSamples() {
      sample.n = 0;
      sample.mesh.length = 0;
      const total = victimMeshes.length;
      const taken = new Set();
      /* coarse cells first, so every part of the body gets its share */
      [0.075, 0.045, 0.025].forEach((cell) => {
        victimMeshes.forEach((mesh) => {
          const pos = mesh.geometry.getAttribute('position');
          const box = burnBox(mesh);
          const start = Math.floor(rnd() * pos.count);
          for (let i = 0; i < pos.count && sample.n < SAMPLES; i += 1) {
            const index = (start + i * 37) % pos.count;
            const x = (pos.getX(index) - box.x) * box.w;
            const y = (pos.getY(index) - box.y) * box.w;
            const z = (pos.getZ(index) - box.z) * box.w;
            const spot = Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
            if (taken.has(cell + spot)) continue;
            taken.add(cell + spot);
            sample.index[sample.n] = index;
            sample.mesh[sample.n] = mesh;
            sample.field[sample.n] = fieldAt(x, y, z);
            sample.n += 1;
          }
        });
      });
      if (!total) sample.n = 0;
    }

    /* Skinned positions of the sample spots, a third of them per call. */
    let samplePhase = 0;
    function moveSamples(all) {
      const stride = all ? 1 : 3;
      for (let i = all ? 0 : samplePhase; i < sample.n; i += stride) {
        const mesh = sample.mesh[i];
        mesh.getVertexPosition(sample.index[i], vTmp);
        toGroup(vTmp.applyMatrix4(mesh.matrixWorld));
        anchors[i * 3] = vTmp.x; anchors[i * 3 + 1] = vTmp.y; anchors[i * 3 + 2] = vTmp.z;
      }
      samplePhase = (samplePhase + 1) % 3;
    }

    function burnBox(mesh) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox;
      const h = Math.max(1e-6, box.max.y - box.min.y);
      return new THREE.Vector4((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2, 1 / h);
    }

    function patchMaterial(material, box) {
      let state = burnStates.get(material);
      if (state) return state;
      state = { uDBurn: { value: -1 }, uDChar: { value: 0 }, uDRim: { value: new THREE.Color(0xff7a22) }, uDBox: { value: box } };
      burnStates.set(material, state);
      material.onBeforeCompile = (shader) => patchBurn(shader, state, false);
      material.customProgramCacheKey = () => 'chess-duel-burn';
      material.needsUpdate = true;
      return state;
    }

    function depthMaterial(state) {
      const depth = new THREE.MeshDepthMaterial();
      depth.onBeforeCompile = (shader) => patchBurn(shader, state, true);
      depth.customProgramCacheKey = () => 'chess-duel-burn-depth';
      return depth;
    }

    const patched = [];
    function patchVictim() {
      victimMeshes.forEach((mesh) => {
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const box = burnBox(mesh);
        const states = list.map((m) => patchMaterial(m, box));
        const depth = depthMaterial(states[0]);
        patched.push({ mesh: mesh, states: states, depth: depth, previous: mesh.customDepthMaterial });
        mesh.customDepthMaterial = depth;
      });
    }

    function setBurn(burn, chr, rim) {
      for (let i = 0; i < patched.length; i += 1) {
        const states = patched[i].states;
        for (let j = 0; j < states.length; j += 1) {
          states[j].uDBurn.value = burn;
          states[j].uDChar.value = chr;
          if (rim) states[j].uDRim.value.copy(rim);
        }
      }
    }

    /* ---- emitting ---- */

    const relative = (value, unit, fallback) => {
      const n = Number(value);
      if (!(n > 0)) return fallback * unit;
      return n > 6 ? n : n * unit;
    };
    const speedOf = (value, base) => {
      const n = Number(value);
      if (!(n > 0)) return base;
      return n >= 0.95 ? n * base : n;
    };
    const dirOf = (d, out) => {
      if (!d || d.length < 3) return out.set(0.8, 0.45, 0).normalize();
      out.set(d[0], d[1], d[2] * ctx.mirror);
      return out.lengthSq() < 1e-9 ? out.set(0, 1, 0) : out.normalize();
    };
    const colorOf = (c, fallback, out) => {
      let value = c;
      if (c && typeof c === 'object') value = c[ctx.side];
      return out.set(value || (typeof fallback === 'object' ? fallback[ctx.side] : fallback));
    };
    const jitter = (dir, spread, out) => {
      out.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(spread * Math.pow(rnd(), 0.6)).add(dir);
      return out.normalize();
    };

    function drop(origin, dir, speed, radius, lig, pre) {
      const p = drops.make();
      p.vx = dir.x * speed; p.vy = dir.y * speed; p.vz = dir.z * speed;
      p.x = origin.x + p.vx * pre;
      p.y = origin.y + p.vy * pre - 0.5 * GRAVITY * pre * pre;
      p.z = origin.z + p.vz * pre;
      p.vy -= GRAVITY * pre;
      p.age = pre;
      p.life = 3;
      p.s0 = radius;
      p.lig = lig;
      p.seed = rnd();
      return p;
    }

    /* A burst: a few strings that break into beads, some heavy blobs, a lot of
       fine spray and a short red mist at the wound. */
    function burst(origin, dir, count, speed, spread) {
      const strings = Math.max(2, Math.round(count / 30));
      const perString = Math.max(6, Math.round(count * 0.4 / strings));
      for (let s = 0; s < strings; s += 1) {
        jitter(dir, spread * 0.8, v3);
        const pre = rnd.range(0.018, 0.042);
        const pace = speed * rnd.range(0.65, 1.3);
        const curl = rnd.range(-0.22, 0.22);
        const thick = rnd.range(0.00065, 0.00105);
        for (let i = 0; i < perString; i += 1) {
          const k = i / (perString - 1);
          v2.copy(v3);
          v2.x += curl * k * k; v2.z -= curl * (1 - k) * 0.5; v2.y += (rnd() - 0.5) * 0.02 - 0.12 * (1 - k) * (1 - k);
          /* uneven beads: thick head, thin neck, a bead here and there */
          const bead = i % 3 === 0 ? 1.25 : 0.7;
          drop(origin, v2.normalize(), pace * (0.3 + k), thick * bead * (1 - 0.5 * k) * rnd.range(0.7, 1.15), 7 - 3 * k, pre);
        }
      }
      const blobs = Math.max(2, Math.round(count * 0.025));
      for (let i = 0; i < blobs; i += 1) {
        jitter(dir, spread * 0.9, v3);
        const pace = speed * rnd.range(0.3, 0.75);
        const pre = rnd.range(0.01, 0.03);
        const size = rnd.range(0.00095, 0.0013);
        drop(origin, v3, pace, size, 2.4, pre);
        for (let j = 1; j < 4; j += 1) drop(origin, v3, pace * (1 - j * 0.13), size * (0.66 - j * 0.12), 4.5, pre);
      }
      const fine = Math.max(0, count - strings * perString - blobs * 4);
      for (let i = 0; i < fine; i += 1) {
        jitter(dir, spread * 1.6, v3);
        const size = rnd();
        drop(origin, v3, speed * rnd.range(0.2, 1.5), 0.0002 + 0.00048 * size * size, 0, rnd.range(0.004, 0.05));
      }
      for (let i = 0; i < 6; i += 1) {
        jitter(dir, spread, v3);
        const pace = speed * rnd.range(0.15, 0.6);
        const p = puff(origin.x + v3.x * 0.003, origin.y + v3.y * 0.003, origin.z + v3.z * 0.003, v3.x * pace, v3.y * pace, v3.z * pace,
          0.0028, rnd.range(0.008, 0.013), rnd.range(0.22, 0.42), rnd.range(0.55, 0.85), 0x6e0606);
        p.grav = 0.05;
      }
    }

    function addDecal(x, z, yaw, sx, sz, pool, dur) {
      const i = decalCount < MAX.decals ? decalCount : decalNext;
      if (decalCount < MAX.decals) decalCount += 1;
      else { decalNext = (decalNext + 1) % MAX.decals; if (decals[i].pool) return null; }
      const d = decals[i];
      d.x = x; d.z = z; d.yaw = yaw; d.sx = sx; d.sz = sz; d.pool = pool; d.seed = rnd(); d.age = 0; d.dur = dur; d.lift = rnd() * 0.00006;
      return d;
    }

    function land(p) {
      const flat = Math.hypot(p.vx, p.vz);
      const speed = Math.hypot(flat, p.vy);
      if (p.s0 < 0.0005 && p.seed < 0.45) return;
      const size = p.s0 * (1.5 + speed * 3 + p.seed * p.seed * 2);
      const long = 1 + Math.min(2.2, flat * 11);
      addDecal(p.x, p.z, Math.atan2(-p.vz, p.vx), size * long, size * (1.1 - (long - 1) * 0.12), 0, 0.07);
    }

    function puff(x, y, z, vx, vy, vz, s0, s1, life, alpha, hex) {
      const p = smokes.pool.make();
      p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
      p.s0 = s0; p.s1 = s1; p.life = life; p.a = alpha; p.drag = 3.2; p.seed = rnd(); p.rot = rnd() * 6.28; p.spin = rnd.range(-0.7, 0.7);
      p.fade = 0.08;
      color.set(hex);
      p.r = color.r; p.g = color.g; p.b = color.b;
      return p;
    }

    function light(kind, x, y, z, size, life, c, alpha) {
      const p = glows.pool.make();
      p.kind = kind; p.x = x; p.y = y; p.z = z; p.s0 = size; p.s1 = size; p.life = life; p.a = alpha;
      p.r = c.r; p.g = c.g; p.b = c.b; p.seed = rnd();
      return p;
    }

    const emberColor = new THREE.Color(0xff8a2a);
    const flameColor = new THREE.Color(0xffffff);

    function ember(x, y, z, c, size) {
      const p = light(0, x, y, z, size, rnd.range(0.5, 1.2), c, 1);
      p.s1 = size * 0.3; p.vx = rnd.range(-0.025, 0.025); p.vy = rnd.range(0.02, 0.085); p.vz = rnd.range(-0.025, 0.025); p.drag = 0.9;
      return p;
    }

    function spark(origin, dir, speed, spread) {
      const p = sparks.pool.make();
      jitter(dir, spread, v3);
      const pace = speed * rnd.range(0.35, 1.3);
      p.vx = v3.x * pace; p.vy = v3.y * pace + 0.04; p.vz = v3.z * pace;
      const pre = rnd.range(0.004, 0.028);
      p.x = origin.x + p.vx * pre; p.y = origin.y + p.vy * pre; p.z = origin.z + p.vz * pre;
      const bouncer = rnd() < 0.3;
      p.life = bouncer ? rnd.range(0.45, 0.85) : rnd.range(0.09, 0.3);
      p.s0 = p.s1 = rnd.range(0.00045, 0.00095);
      p.grav = GRAVITY * 1.3; p.drag = 1.6; p.bounce = 0.45; p.r = 1; p.g = 0.8; p.b = 0.55; p.fade = 0.001;
    }

    function dustRing(f, s, radius, amount) {
      const n = Math.round(clamp(relative(amount, 22, 1), 6, 40));
      for (let i = 0; i < n; i += 1) {
        const a = (i + rnd()) / n * Math.PI * 2;
        const c = Math.cos(a);
        const d = Math.sin(a);
        const r = radius * rnd.range(0.12, 0.4);
        const out = radius * rnd.range(2.2, 3.4);
        puff(f + c * r, floorY + rnd.range(0.0008, 0.004), s + d * r, c * out, rnd.range(0.004, 0.02), d * out,
          radius * 0.12, radius * rnd.range(0.3, 0.55), rnd.range(0.7, 1.3), rnd.range(0.5, 0.8), 0x9b8872);
      }
      for (let i = 0; i < 5; i += 1) {
        puff(f + rnd.range(-0.4, 0.4) * radius, floorY + 0.004, s + rnd.range(-0.4, 0.4) * radius,
          rnd.range(-0.01, 0.01), rnd.range(0.02, 0.055), rnd.range(-0.01, 0.01), radius * 0.2, radius * 0.6, rnd.range(1, 1.6), 0.3, 0xa89884);
      }
      for (let i = 0; i < 16; i += 1) {
        const a = rnd() * Math.PI * 2;
        const p = light(3, f, floorY + 0.001, s, rnd.range(0.0004, 0.001), rnd.range(0.5, 0.9), color.set(0x000000), 1);
        const out = radius * rnd.range(3, 8);
        p.vx = Math.cos(a) * out; p.vz = Math.sin(a) * out; p.vy = rnd.range(0.04, 0.13); p.grav = GRAVITY; p.drag = 1; p.spin = rnd.range(-9, 9);
      }
    }

    /* ---- events ---- */

    const handlers = {
      blood(e) {
        const who = e.who === 'attacker' ? ctx.attacker : ctx.victim;
        const at = bonePoint(who, e.bone, v1);
        if (!at) return;
        burst(at, dirOf(e.dir, aim), Math.round(clamp(relative(e.amount, 120, 1), 8, 180)), speedOf(e.speed, 0.2), clamp(e.spread === undefined ? 0.45 : e.spread, 0.05, 1.5));
      },
      gush(e) {
        const who = e.who === 'attacker' ? ctx.attacker : ctx.victim;
        if (!bonePoint(who, e.bone, v1)) return;
        gush.on = true; gush.age = 0; gush.carry = 0; gush.figure = who; gush.bone = e.bone;
        gush.dur = e.dur > 0 ? e.dur : 0.8;
        gush.rate = relative(e.rate, 230, 1);
        gush.speed = speedOf(e.speed, 0.17);
        dirOf(e.dir, gush.dir);
      },
      pool(e) {
        if (!bonePoint(ctx.victim, e.bone || 'Hips', v1)) return;
        let radius = e.radius > 0 ? e.radius : 0.022;
        if (radius > 0.3) radius *= square;
        const d = addDecal(v1.x, v1.z, rnd() * 6.28, radius * 1.18, radius * 0.96, 1, e.dur > 0 ? e.dur : 1.6);
        if (d) poolGrow.push(d);
      },
      sparks(e) {
        const who = e.who === 'attacker' ? ctx.attacker : ctx.victim;
        if (!e.always && who.armor !== true) return;
        const at = bonePoint(who, e.bone, v1);
        if (!at) return;
        dirOf(e.dir, v2);
        const n = Math.round(clamp(relative(e.amount, 34, 1), 6, MAX.sparks));
        at.addScaledVector(v2, 0.008);
        for (let i = 0; i < n; i += 1) spark(at, v2, 0.34, 0.95);
        const c = color.set(0xffd9a0);
        light(2, at.x, at.y, at.z, 0.011, 0.14, c, 0.9).fade = 0.001;
      },
      dust(e) {
        dustRing(e.f || 0, (e.s || 0) * ctx.mirror, e.radius > 0 ? e.radius : 0.028, e.amount);
      },
      shock(e) {
        const radius = e.radius > 0 ? e.radius : 0.055;
        shock.on = true; shock.age = 0; shock.dur = e.dur > 0 ? e.dur : 0.45;
        shockMesh.position.set(e.f || 0, floorY + DECAL_LIFT + 0.0001, (e.s || 0) * ctx.mirror);
        shockMesh.scale.set(radius, 1, radius);
        shockMaterial.uniforms.uSeed.value = rnd();
        shockMaterial.uniforms.uK.value = 0.001;
        shockMesh.visible = true;
      },
      flash(e) {
        const who = e.who === 'attacker' ? ctx.attacker : ctx.victim;
        if (e.bone) { if (!bonePoint(who, e.bone, v1)) return; } else v1.set(e.f || 0, e.u === undefined ? 0.04 : e.u, (e.s || 0) * ctx.mirror);
        /* a hand's width towards the sides, so the light rakes over the body instead of sitting inside it */
        flashLight.position.set(v1.x - 0.01, v1.y + 0.012, v1.z + 0.016 * ctx.mirror);
        colorOf(e.color, '#ffd9b0', flashLight.color);
        const spot = light(2, v1.x, v1.y, v1.z, 0.02, e.dur > 0 ? e.dur : 0.16, flashLight.color, 0.32);
        spot.fade = 0.001;
        flash.on = true; flash.age = 0; flash.dur = e.dur > 0 ? e.dur : 0.16;
        flash.peak = 0.012 * clamp(e.intensity === undefined ? 1 : e.intensity, 0, 8);
        flashLight.intensity = flash.peak;
      },
      trail(e, t) {
        const w = ctx.weapon;
        if (!w) return;
        let tip = null;
        let base = null;
        w.traverse((n) => { if (/_tip$/.test(n.name)) tip = n; else if (/_base$/.test(n.name)) base = n; });
        if (!tip || !base) return;
        trailRec.on = true; trailRec.tip = tip; trailRec.base = base; trailRec.count = 0; trailRec.head = 0; trailRec.clock = 0;
        trailRec.to = e.to > t ? e.to : t + 0.3;
      },
      glow(e, t) {
        glow.who = e.who === 'attacker' || e.who === undefined ? ctx.attacker : ctx.victim;
        glow.bone = e.bone || 'RightHand';
        glow.on = true; glow.age = 0; glow.from = t; glow.to = e.to > t ? e.to : t + 0.8;
        glow.size = e.size > 0 ? (e.size > 0.3 ? e.size * 0.02 : e.size) : 0.018;
        colorOf(e.color, { white: '#ffb22e', black: '#8a3cff' }, glow.color);
        glowLight.color.copy(glow.color);
      },
      beam(e, t) {
        beam.on = true; beam.age = 0; beam.from = t; beam.to = e.to > t ? e.to : t + 1.2;
        beam.radius = e.radius > 0 ? e.radius : 0.022;
        colorOf(e.color, { white: '#ffcb5c', black: '#8f52ff' }, beam.color);
        beamMaterial.uniforms.uColor.value.copy(beam.color);
        beamMesh.position.set(e.f || 0, floorY + DECAL_LIFT, (e.s || 0) * ctx.mirror);
        beamMesh.scale.set(beam.radius, 0.17, beam.radius);
      },
      fire(e, t) {
        if (!sample.n) return;
        fire.on = true; fire.age = 0; fire.from = t; fire.to = e.to > t ? e.to : t + 1.6;
        fire.char = clamp(e.char === undefined ? 0.8 : e.char, 0, 1);
        refresh();
        moveSamples(true);
      },
      magic(e, t) {
        if (!bonePoint(ctx.victim, 'Hips', magicFx.centre)) return;
        magicFx.rest = magicFx.centre.y;
        magicFx.on = true; magicFx.age = 0; magicFx.from = t; magicFx.to = e.to > t ? e.to : t + 1.4;
        colorOf(e.color, { white: '#ffae1f', black: '#7a2ee6' }, magicFx.color);
        magic.mesh.material.uniforms.uColor.value.copy(magicFx.color);
        glowLight.color.copy(magicFx.color);
      },
      dissolve(e) {
        if (!patched.length) return;
        dissolve.on = true; dissolve.age = 0; dissolve.dur = e.dur > 0 ? e.dur : 1.4; dissolve.p = 0;
        colorOf(e.color, '#ff6a14', dissolve.color);
        dissolve.done = new Uint8Array(SAMPLES);
        refresh();
        moveSamples(true);
        setBurn(0, fire.heat, dissolve.color);
      }
    };

    function fireEvent(event, t) {
      const handler = event && handlers[event.type];
      if (!handler) return false;
      if (ctx) { refresh(); handler(event, t); }
      return true;
    }

    /* ---- per frame ---- */

    function updateDrops(dt) {
      const floor = floorY + DECAL_LIFT;
      for (let i = drops.count - 1; i >= 0; i -= 1) {
        const p = drops.list[i];
        p.age += dt;
        p.vy -= GRAVITY * dt;
        const keep = Math.exp(-(p.s0 < 0.0005 ? 3.5 : 1.3) * dt);
        p.vx *= keep; p.vz *= keep;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        if (p.y <= floor && p.vy < 0) { land(p); drops.kill(i); }
        else if (p.age > p.life) drops.kill(i);
      }
      const remain = dissolve.on ? 1 - smooth(0.35, 0.95, dissolve.p) : 1;
      for (let i = 0; i < drops.count; i += 1) {
        const p = drops.list[i];
        const speed = Math.hypot(p.vx, p.vy, p.vz);
        /* young strings are drawn long so their drops join into one ligament */
        const stretch = Math.max(1 + speed * (p.s0 > 0.0009 ? 4 : 6), p.lig * 1.7 * Math.exp(-p.age * 6));
        const thin = p.s0 * remain / Math.pow(stretch, 0.3);
        v1.set(p.vx, p.vy, p.vz);
        if (speed > 1e-5) quat.setFromUnitVectors(UP, v1.multiplyScalar(1 / speed)); else quat.identity();
        matrix.compose(v2.set(p.x, p.y, p.z), quat, scaleV.set(thin, p.s0 * remain * Math.min(stretch, 11), thin));
        dropMesh.setMatrixAt(i, matrix);
        color.setRGB(0.11 + p.seed * 0.14, 0.0015 + p.seed * 0.002, 0.0015 + p.seed * 0.0015);
        dropMesh.setColorAt(i, color);
      }
      dropMesh.count = drops.count;
      dropMesh.visible = drops.count > 0;
      if (drops.count) { dropMesh.instanceMatrix.needsUpdate = true; dropMesh.instanceColor.needsUpdate = true; }
    }

    function updateDecals(dt) {
      const alpha = dissolve.on ? 1 - smooth(0.4, 1, dissolve.p) : 1;
      for (let i = 0; i < decalCount; i += 1) {
        const d = decals[i];
        d.age += dt;
        const k = clamp(d.age / d.dur, 0, 1);
        const grown = d.pool ? 0.18 + 0.82 * (1 - Math.pow(1 - k, 2.4)) : 0.55 + 0.45 * k;
        quat.setFromAxisAngle(UP, d.yaw);
        matrix.compose(v1.set(d.x, floorY + DECAL_LIFT + (d.pool ? 0 : 0.00004 + d.lift), d.z), quat, scaleV.set(d.sx * grown, 1, d.sz * grown));
        decalMesh.setMatrixAt(i, matrix);
        const o = i * 4;
        decalData.array[o] = d.seed; decalData.array[o + 1] = d.pool; decalData.array[o + 2] = alpha; decalData.array[o + 3] = k;
        color.setRGB(d.pool ? 0.085 : 0.11, 0.0009, 0.0012);
        decalMesh.setColorAt(i, color);
      }
      decalMesh.count = decalCount;
      decalMesh.visible = decalCount > 0 && alpha > 0.001;
      if (decalCount) { decalMesh.instanceMatrix.needsUpdate = true; decalMesh.instanceColor.needsUpdate = true; decalData.needsUpdate = true; }
    }

    function updateGush(dt) {
      if (!gush.on) return;
      gush.age += dt;
      if (gush.age >= gush.dur || !bonePoint(gush.figure, gush.bone, v1)) { gush.on = false; return; }
      v1.addScaledVector(gush.dir, 0.006);
      /* a heart beat: hard jets that die down */
      const beat = Math.pow(Math.max(0, Math.sin(gush.age * Math.PI * 6.4 + 1)), 2);
      const force = (1 - gush.age / gush.dur * 0.6) * (0.3 + 0.7 * beat);
      gush.carry += gush.rate * force * dt;
      const floor = floorY + DECAL_LIFT;
      while (gush.carry >= 1) {
        gush.carry -= 1;
        jitter(gush.dir, 0.04, v3);
        const radius = rnd() < 0.12 ? rnd.range(0.001, 0.0013) : rnd.range(0.0004, 0.00085);
        if (v1.y > floor) drop(v1, v3, gush.speed * (0.45 + 0.85 * force) * rnd.range(0.93, 1.07), radius, 6, rnd() * dt);
      }
    }

    function updateFire(dt, t) {
      if (!fire.on) return;
      fire.age += dt;
      const alive = t < fire.to;
      const rise = smooth(0, 0.35, fire.age) * (1 - smooth(fire.to - 0.25, fire.to + 0.05, t));
      const remain = dissolve.on ? 1 - smooth(0.15, 0.8, dissolve.p) : 1;
      const power = rise * remain;
      fire.heat = Math.max(fire.heat, fire.char * smooth(0, (fire.to - fire.from) * 0.8, fire.age));
      setBurn(dissolve.on ? dissolve.p : -1, fire.heat, null);
      if (!alive && power <= 0) { if (t > fire.to + 0.4) fire.on = false; return; }
      fire.carry += 230 * power * dt;
      while (fire.carry >= 1) {
        fire.carry -= 1;
        const i = Math.floor(rnd() * sample.n);
        if (dissolve.on && sample.field[i] < dissolve.p) continue;
        const big = rnd();
        const p = light(1, rnd.range(-0.0015, 0.0015), rnd.range(-0.0015, 0.001), rnd.range(-0.0015, 0.0015), 0.0028 + big * big * 0.005, rnd.range(0.22, 0.46), flameColor, rnd.range(0.55, 0.9));
        p.s1 = p.s0 * 0.7; p.anchor = i; p.vy = rnd.range(0.035, 0.085); p.rot = 0; p.vx = rnd.range(-0.006, 0.006); p.fade = 0.22;
        if (rnd() < 0.13) {
          const o = i * 3;
          ember(anchors[o], anchors[o + 1], anchors[o + 2], emberColor, rnd.range(0.0005, 0.0011));
        }
      }
      fire.smoke += 15 * power * dt;
      while (fire.smoke >= 1) {
        fire.smoke -= 1;
        const o = Math.floor(rnd() * sample.n) * 3;
        puff(anchors[o], anchors[o + 1] + 0.012, anchors[o + 2], rnd.range(-0.012, 0.012), rnd.range(0.05, 0.085), rnd.range(-0.012, 0.012),
          0.004, rnd.range(0.012, 0.02), rnd.range(0.8, 1.3), rnd.range(0.18, 0.34), 0x201b18).drag = 0.8;
      }
    }

    function updateDissolve(dt) {
      if (!dissolve.on) return;
      dissolve.age += dt;
      const k = clamp(dissolve.age / dissolve.dur, 0, 1);
      dissolve.p = k * 1.04;
      setBurn(dissolve.p, fire.heat, dissolve.color);
      for (let i = 0; i < sample.n; i += 1) {
        if (dissolve.done[i] || sample.field[i] > dissolve.p) continue;
        dissolve.done[i] = 1;
        const o = i * 3;
        const p = light(3, anchors[o], anchors[o + 1], anchors[o + 2], rnd.range(0.0006, 0.0015), rnd.range(0.7, 1.5), dissolve.color, 1);
        p.vx = rnd.range(-0.014, 0.022); p.vy = rnd.range(0.008, 0.05); p.vz = rnd.range(-0.016, 0.016); p.spin = rnd.range(-5, 5);
        p.drag = 0.7; p.grav = -0.012; p.fade = 0.02;
        if (rnd() < 0.8) ember(anchors[o], anchors[o + 1], anchors[o + 2], dissolve.color, rnd.range(0.0004, 0.001));
        if (rnd() < 0.06) puff(anchors[o], anchors[o + 1], anchors[o + 2], 0, 0.02, 0, 0.003, 0.011, 1.1, 0.2, 0x3a332e).drag = 0.8;
      }
    }

    function updateMagic(dt, t) {
      if (!magicFx.on) { magic.mesh.visible = false; magicFx.k = 0; return; }
      magicFx.age += dt;
      const k = smooth(0, 0.35, magicFx.age) * (1 - smooth(magicFx.to - 0.2, magicFx.to + 0.15, t));
      magicFx.k = k;
      if (t > magicFx.to + 0.15) { magicFx.on = false; magic.mesh.visible = false; return; }
      bonePoint(ctx.victim, 'Hips', magicFx.centre);
      const cx = magicFx.centre.x;
      const cz = magicFx.centre.z;
      /* the spell carries the body: the ribbons rise with it */
      const ground = floorY + Math.max(0, magicFx.centre.y - magicFx.rest) * 0.85;
      const pos = magic.position.array;
      const alpha = magic.alpha.array;
      /* the ribbons wind tighter as the spell closes */
      const squeeze = 1 - 0.35 * smooth(0, 1, (t - magicFx.from) / (magicFx.to - magicFx.from));
      for (let s = 0; s < RIBBONS; s += 1) {
        const way = s % 2 ? -1 : 1;
        const phase = s * 2.39996;
        const lift = (magicFx.age * 0.42 + s / RIBBONS) % 1;
        const life = Math.sin(lift * Math.PI);
        const head = magicFx.age * (4.3 + s * 0.35) * way + phase;
        for (let i = 0; i <= RIBBON_SEG; i += 1) {
          const u = i / RIBBON_SEG;
          const a = head - way * (1 - u) * (2.3 + s * 0.2);
          const radius = (0.017 + 0.007 * Math.sin(phase * 3 + u * 2.2 + magicFx.age) + 0.0025 * Math.sin(u * 9 + phase - magicFx.age * 7)) * squeeze * (1.35 - 0.35 * smooth(0, 0.5, magicFx.age));
          const y = ground + 0.004 + lift * 0.062 + (u - 0.5) * 0.04 + Math.sin(a * 1.7 + phase) * 0.006;
          const x = cx + Math.cos(a) * radius;
          const z = cz + Math.sin(a) * radius;
          const width = 0.0058 * Math.sin(Math.min(1, u * 1.04) * Math.PI) + 0.0001;
          const o = (s * (RIBBON_SEG + 1) * 2 + i * 2) * 3;
          pos[o] = x; pos[o + 1] = y - width; pos[o + 2] = z;
          pos[o + 3] = x; pos[o + 4] = y + width; pos[o + 5] = z;
          const al = k * life * Math.pow(u, 0.8) * (1 - smooth(0.9, 1, u));
          alpha[o / 3] = al; alpha[o / 3 + 1] = al;
        }
      }
      magic.position.needsUpdate = magic.alpha.needsUpdate = true;
      magic.mesh.material.uniforms.uT.value = magicFx.age;
      magic.mesh.visible = k > 0;
      magicFx.carry += 70 * k * dt;
      while (magicFx.carry >= 1) {
        magicFx.carry -= 1;
        const a = rnd() * 6.283;
        const r = rnd.range(0.008, 0.03);
        const p = light(0, cx + Math.cos(a) * r, ground + rnd.range(0.003, 0.06), cz + Math.sin(a) * r, rnd.range(0.0004, 0.0012), rnd.range(0.35, 0.8), magicFx.color, 0.95);
        p.vx = -Math.sin(a) * 0.045; p.vz = Math.cos(a) * 0.045; p.vy = rnd.range(0.008, 0.045); p.drag = 0.8; p.fade = 0.3;
      }
    }

    function updateBeam(dt, t) {
      if (!beam.on) { beamMesh.visible = false; beam.k = 0; return; }
      beam.age += dt;
      beam.k = smooth(0, 0.22, beam.age) * (1 - smooth(beam.to - 0.25, beam.to + 0.1, t));
      if (t > beam.to + 0.1) { beam.on = false; beamMesh.visible = false; return; }
      beamMaterial.uniforms.uA.value = beam.k;
      beamMaterial.uniforms.uT.value = beam.age;
      beamMesh.visible = beam.k > 0;
      beamMesh.scale.x = beamMesh.scale.z = beam.radius * (0.55 + 0.45 * smooth(0, 0.3, beam.age));
      beam.carry += 36 * beam.k * dt;
      while (beam.carry >= 1) {
        beam.carry -= 1;
        const a = rnd() * 6.283;
        const r = Math.sqrt(rnd()) * beam.radius * 0.85;
        const p = light(0, beamMesh.position.x + Math.cos(a) * r, floorY + rnd.range(0.004, 0.11), beamMesh.position.z + Math.sin(a) * r, rnd.range(0.00035, 0.0009), rnd.range(0.5, 1), beam.color, 0.9);
        p.vy = rnd.range(-0.012, 0.03); p.vx = rnd.range(-0.004, 0.004); p.fade = 0.3;
      }
    }

    function updateGlow(dt, t) {
      if (!glow.on) { glow.k = 0; return; }
      glow.age += dt;
      const grow = smooth(glow.from, glow.to, t);
      const fade = 1 - smooth(glow.to, glow.to + 0.18, t);
      glow.k = (0.25 + 0.75 * grow) * fade * smooth(0, 0.08, glow.age);
      if (t > glow.to + 0.18) { glow.on = false; glow.k = 0; return; }
      let found = null;
      if (glow.bone === 'weapon' || glow.bone === 'tip') {
        if (ctx.weapon) {
          let tip = null;
          ctx.weapon.traverse((n) => { if (/_tip$/.test(n.name)) tip = n; });
          const node = tip || ctx.weapon;
          node.updateWorldMatrix(true, false);
          found = toGroup(glow.at.setFromMatrixPosition(node.matrixWorld));
        }
      } else found = bonePoint(glow.who, glow.bone, glow.at);
      if (!found) { glow.on = false; glow.k = 0; return; }
      if (dt <= 0) return;
      /* redrawn every frame */
      const flicker = 1 + 0.08 * Math.sin(glow.age * 37) + 0.05 * Math.sin(glow.age * 61);
      const size = glow.size * (0.35 + 0.65 * grow) * flicker;
      const halo = light(2, glow.at.x, glow.at.y, glow.at.z, size, 1, glow.color, 0.95 * glow.k);
      halo.once = 1; halo.seed = 0.3;
      if (rnd() < dt * 45 * glow.k) {
        const a = rnd() * 6.283;
        const b = rnd.range(-1, 1);
        const p = light(0, glow.at.x + Math.cos(a) * size, glow.at.y + b * size, glow.at.z + Math.sin(a) * size, rnd.range(0.0004, 0.0008), 0.32, glow.color, 1);
        p.vx = -Math.cos(a) * size * 2.6; p.vy = -b * size * 2.6; p.vz = -Math.sin(a) * size * 2.6; p.fade = 0.3;
      }
    }

    function updateTrail(dt, t) {
      if (!trailRec.on) { trail.mesh.visible = false; return; }
      const samples = trailRec.samples;
      if (dt > 0) {
        trailRec.clock += dt;
        if (t <= trailRec.to) {
          trailRec.head = (trailRec.head + 1) % samples.length;
          const s = samples[trailRec.head];
          s.t = trailRec.clock;
          trailRec.tip.updateWorldMatrix(true, false);
          trailRec.base.updateWorldMatrix(true, false);
          toGroup(s.a.setFromMatrixPosition(trailRec.base.matrixWorld));
          toGroup(s.b.setFromMatrixPosition(trailRec.tip.matrixWorld));
          trailRec.count = Math.min(samples.length, trailRec.count + 1);
        }
      }
      let used = 0;
      while (used < trailRec.count && trailRec.clock - samples[(trailRec.head - used + samples.length) % samples.length].t <= TRAIL_S) used += 1;
      if (used < 2) { trail.mesh.visible = false; if (t > trailRec.to) trailRec.on = false; return; }
      const pos = trail.position.array;
      const alpha = trail.alpha.array;
      const at = (i) => samples[(trailRec.head - clamp(i, 0, used - 1) + samples.length) % samples.length];
      const spline = (p0, p1, p2, p3, f, o) => {
        const f2 = f * f;
        const f3 = f2 * f;
        const a = -0.5 * f3 + f2 - 0.5 * f;
        const b = 1.5 * f3 - 2.5 * f2 + 1;
        const c = -1.5 * f3 + 2 * f2 + 0.5 * f;
        const d = 0.5 * f3 - 0.5 * f2;
        pos[o] = p0.x * a + p1.x * b + p2.x * c + p3.x * d;
        pos[o + 1] = p0.y * a + p1.y * b + p2.y * c + p3.y * d;
        pos[o + 2] = p0.z * a + p1.z * b + p2.z * c + p3.z * d;
      };
      for (let i = 0; i <= trailSteps; i += 1) {
        const x = i / trailSteps * (used - 1);
        const j = Math.min(used - 2, Math.floor(x));
        const f = x - j;
        const s0 = at(j - 1);
        const s1 = at(j);
        const s2 = at(j + 1);
        const s3 = at(j + 2);
        spline(s0.a, s1.a, s2.a, s3.a, f, i * 6);
        spline(s0.b, s1.b, s2.b, s3.b, f, i * 6 + 3);
        const age = trailRec.clock - (s1.t + (s2.t - s1.t) * f);
        const k = 1 - clamp(age / TRAIL_S, 0, 1);
        alpha[i * 2] = alpha[i * 2 + 1] = k * k * smooth(0, 0.06, i / trailSteps + 0.02);
        /* the ribbon narrows towards its end */
        const o = i * 6;
        const narrow = (1 - k) * 0.7;
        pos[o] += (pos[o + 3] - pos[o]) * narrow;
        pos[o + 1] += (pos[o + 4] - pos[o + 1]) * narrow;
        pos[o + 2] += (pos[o + 5] - pos[o + 2]) * narrow;
      }
      trail.position.needsUpdate = trail.alpha.needsUpdate = true;
      trail.mesh.visible = true;
    }

    function updateLights(dt, t) {
      if (flash.on) {
        flash.age += dt;
        const k = 1 - flash.age / flash.dur;
        flashLight.intensity = k > 0 ? flash.peak * k * k : 0;
        if (k <= 0) flash.on = false;
      }
      let power = 0;
      const flicker = 1 + 0.16 * Math.sin(t * 43) * Math.sin(t * 17) + 0.1 * Math.sin(t * 71);
      if (fire.on && sample.n) {
        const f = smooth(0, 0.3, fire.age) * (1 - smooth(fire.to - 0.25, fire.to + 0.1, t)) * (dissolve.on ? 1 - smooth(0.2, 0.9, dissolve.p) : 1);
        if (f > 0 && bonePoint(ctx.victim, 'Spine1', v1)) {
          glowLight.position.set(v1.x - 0.018, v1.y + 0.01, v1.z + 0.022 * ctx.mirror);
          glowLight.color.set(0xff7a20);
          power = 0.003 * f * flicker;
        }
      }
      if (dissolve.on) {
        const d = Math.sin(clamp(dissolve.p, 0, 1) * Math.PI) * 0.0012;
        if (d > power && bonePoint(ctx.victim, 'Spine1', v1)) { glowLight.position.set(v1.x - 0.015, v1.y, v1.z + 0.02 * ctx.mirror); glowLight.color.copy(dissolve.color); power = d * flicker; }
      }
      if (magicFx.k * 0.002 > power) {
        power = magicFx.k * 0.002;
        glowLight.color.copy(magicFx.color);
        glowLight.position.set(magicFx.centre.x - 0.02, magicFx.centre.y + 0.01, magicFx.centre.z + 0.024 * ctx.mirror);
      }
      if (beam.k * 0.003 > power) {
        power = beam.k * 0.003;
        glowLight.color.copy(beam.color);
        glowLight.position.set(beamMesh.position.x, floorY + 0.095, beamMesh.position.z + 0.012 * ctx.mirror);
      }
      if (glow.k * 0.0022 > power) {
        power = glow.k * 0.0022;
        glowLight.color.copy(glow.color);
        glowLight.position.copy(glow.at);
        glowLight.position.z += 0.008 * ctx.mirror;
      }
      glowLight.intensity = power;
    }

    function update(dtDuel, dtReal, t) {
      if (!ctx) return;
      const dt = Math.max(0, dtDuel || 0);
      time = t === undefined ? time + dt : t;
      refresh();
      if ((fire.on || dissolve.on) && dt > 0) {
        for (let i = 0; i < victimMeshes.length; i += 1) victimMeshes[i].updateWorldMatrix(true, true);
        moveSamples(false);
      }
      updateGush(dt);
      updateFire(dt, time);
      updateDissolve(dt);
      updateMagic(dt, time);
      updateBeam(dt, time);
      updateGlow(dt, time);
      updateTrail(dt, time);
      updateDrops(dt);
      updateDecals(dt);
      sparks.step(dt, floorY + DECAL_LIFT, null);
      smokes.material.uniforms.uFloor.value = floorY;
      smokes.step(dt, floorY, null);
      glows.step(dt, floorY + DECAL_LIFT, anchors);
      if (shock.on) {
        shock.age += dt;
        const k = shock.age / shock.dur;
        shockMaterial.uniforms.uK.value = Math.min(1, k);
        if (k >= 1) { shock.on = false; shockMesh.visible = false; }
      }
      updateLights(dt, time);
    }

    function end() {
      drops.clear();
      decalCount = 0;
      decalNext = 0;
      poolGrow.length = 0;
      dropMesh.count = decalMesh.count = 0;
      smokes.clear();
      glows.clear();
      sparks.clear();
      [dropMesh, decalMesh, shockMesh, beamMesh, trail.mesh, magic.mesh].forEach((m) => { m.visible = false; });
      [flash, shock, gush, fire, magicFx, beam, glow, dissolve].forEach((e) => { e.on = false; });
      trailRec.on = false;
      trailRec.tip = trailRec.base = null;
      fire.heat = 0;
      magicFx.k = beam.k = glow.k = 0;
      flashLight.intensity = glowLight.intensity = 0;
      /* Inert uniforms render exactly like the unpatched material. */
      setBurn(-1, 0, null);
      patched.forEach((p) => { p.mesh.customDepthMaterial = p.previous; p.depth.dispose(); });
      patched.length = 0;
      victimMeshes = [];
      sample.n = 0;
      sample.mesh.length = 0;
      gush.figure = glow.who = null;
      ctx = null;
    }

    function begin(context) {
      if (ctx) end();
      ctx = Object.assign({ mirror: 1, side: 'white' }, context);
      ctx.mirror = ctx.mirror < 0 ? -1 : 1;
      rnd.reset(90217);
      time = 0;
      refresh();
      floorY = 0;
      const holder = ctx.victim && ctx.victim.holder;
      if (holder) {
        holder.updateWorldMatrix(true, true);
        const y = toGroup(v1.setFromMatrixPosition(holder.matrixWorld)).y - FIGURE_LIFT;
        if (Math.abs(y) < 0.004) floorY = y;
      }
      victimMeshes = skinnedMeshes(ctx.victim);
      patchVictim();
      buildSamples();
    }

    /* Compiles every program and uploads every texture before the first hit. */
    function warm(renderer, scene, camera) {
      if (!renderer || !scene || !camera) return;
      const meshes = [dropMesh, decalMesh, shockMesh, beamMesh, trail.mesh, magic.mesh, smokes.mesh, glows.mesh, sparks.mesh];
      const before = meshes.map((m) => [m.visible, m.count, m.geometry.instanceCount]);
      /* One stand-in per kind of figure material, so its burn variant is compiled too.
         It is kept (not drawn) for as long as the effects live, and so is the program. */
      const seen = new Set(warmDummies.map((d) => d.key));
      const added = [];
      scene.traverse((node) => {
        if (!node.isSkinnedMesh || Array.isArray(node.material) || node.userData.duelWarm) return;
        const m = node.material;
        const key = [m.type, !!m.map, !!m.normalMap, !!m.roughnessMap, !!m.metalnessMap, !!m.aoMap, !!m.emissiveMap, m.side, m.transparent, m.vertexColors].join();
        if (seen.has(key)) return;
        seen.add(key);
        const material = m.clone();
        const state = patchMaterial(material, burnBox(node));
        const dummy = new THREE.SkinnedMesh(node.geometry, material);
        dummy.bind(node.skeleton, node.bindMatrix);
        dummy.customDepthMaterial = depthMaterial(state);
        dummy.castShadow = true;
        dummy.receiveShadow = node.receiveShadow;
        dummy.frustumCulled = false;
        dummy.userData.duelWarm = true;
        warmDummies.push({ key: key, mesh: dummy, material: material, depth: dummy.customDepthMaterial, state: state });
      });
      warmDummies.forEach((d) => { d.state.uDBurn.value = 5; group.add(d.mesh); added.push(d.mesh); });
      matrix.makeScale(0, 0, 0);
      dropMesh.setMatrixAt(0, matrix);
      decalMesh.setMatrixAt(0, matrix);
      dropMesh.count = decalMesh.count = 1;
      [smokes, glows, sparks].forEach((s) => { s.mesh.geometry.instanceCount = 1; s.mesh.geometry.getAttribute('iA').array.fill(0, 0, 4); s.mesh.geometry.getAttribute('iA').needsUpdate = true; });
      shockMaterial.uniforms.uK.value = 1;
      beamMaterial.uniforms.uA.value = 0;
      magic.alpha.array.fill(0);
      trail.alpha.array.fill(0);
      meshes.forEach((m) => { m.visible = true; });
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
      if (renderer.initTexture) renderer.initTexture(noise);
      meshes.forEach((m, i) => {
        m.visible = before[i][0];
        if (m.isInstancedMesh) m.count = before[i][1];
        else if (m.geometry.isInstancedBufferGeometry) m.geometry.instanceCount = before[i][2];
      });
      added.forEach((m) => group.remove(m));
    }

    function dispose() {
      end();
      [dropMesh, decalMesh, shockMesh, beamMesh, trail.mesh, magic.mesh, smokes.mesh, glows.mesh, sparks.mesh, flashLight, glowLight]
        .forEach((o) => group.remove(o));
      dropMesh.dispose();
      decalMesh.dispose();
      smokes.dispose();
      glows.dispose();
      sparks.dispose();
      owned.forEach((x) => x.dispose());
      warmDummies.forEach((d) => { d.material.dispose(); d.depth.dispose(); });
      warmDummies = [];
    }

    return { begin: begin, fire: fireEvent, update: update, end: end, warm: warm, dispose: dispose };
  }

  window.ChessDuelFx = { create: create };
})();
