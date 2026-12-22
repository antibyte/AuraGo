/* AuraGo chess - building blocks of the duel effects.
 *
 * Seeded random numbers, the noise texture, the particle system with its
 * shaders, the burning shader of the victim and the surfaces on which the
 * effects are drawn (decals, shock ring, light column, ribbons). Used by
 * chess-3d-duel-fx.js and, for its dust, by chess-3d-shatter.js. Both read
 * window.ChessDuelKit when they are created, not when they are loaded.
 */
(function () {
  'use strict';

  /* Gravity scaled to the figures: a fall from chest height takes half a second. */
  const GRAVITY = 9.81 / 22 * 1.2;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  function makeRandom(seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.range = (lo, hi) => lo + (hi - lo) * next();
    next.reset = (s) => { a = s >>> 0; };
    return next;
  }

  /* Tileable value noise: R coarse fbm, G fine fbm, B ridged, A white. */
  function makeNoiseTexture(THREE, size) {
    const rnd = makeRandom(7321);
    const lattice = [8, 16, 32, 64].map((n) => { const g = new Float32Array(n * n * 3); for (let i = 0; i < g.length; i += 1) g[i] = rnd(); return { n: n, g: g }; });
    const at = (l, x, y, c) => {
      const fx = x * l.n;
      const fy = y * l.n;
      const x0 = Math.floor(fx) % l.n;
      const y0 = Math.floor(fy) % l.n;
      const x1 = (x0 + 1) % l.n;
      const y1 = (y0 + 1) % l.n;
      const kx = smooth(0, 1, fx - Math.floor(fx));
      const ky = smooth(0, 1, fy - Math.floor(fy));
      const v = (i, j) => l.g[(j * l.n + i) * 3 + c];
      return (v(x0, y0) * (1 - kx) + v(x1, y0) * kx) * (1 - ky) + (v(x0, y1) * (1 - kx) + v(x1, y1) * kx) * ky;
    };
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const u = x / size;
        const v = y / size;
        const i = (y * size + x) * 4;
        data[i] = 255 * clamp((at(lattice[0], u, v, 0) * 0.55 + at(lattice[1], u, v, 0) * 0.3 + at(lattice[2], u, v, 0) * 0.15 - 0.5) * 1.5 + 0.5, 0, 1);
        data[i + 1] = 255 * clamp((at(lattice[1], u, v, 1) * 0.55 + at(lattice[2], u, v, 1) * 0.3 + at(lattice[3], u, v, 1) * 0.15 - 0.5) * 1.6 + 0.5, 0, 1);
        data[i + 2] = 255 * Math.pow(1 - Math.abs(at(lattice[1], u, v, 2) * 2 - 1), 2);
        data[i + 3] = 255 * rnd();
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  /* ---- particle shaders -------------------------------------------------- */
  /* Output is premultiplied: occ 0 adds light, occ 1 covers what is behind. */

  const OUT = `
    void duelOut(vec3 col, float cov, float occ) {
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(gl_FragColor.rgb * cov, cov * occ);
    }`;

  const VERT = `
    attribute vec3 iPos; attribute vec3 iVel; attribute vec4 iA; attribute vec4 iC;
    uniform float uFloor;
    varying vec2 vUv; varying vec4 vA; varying vec4 vC; varying float vH; varying float vSeed;
    void main() {
      vUv = position.xy * 2.0; vA = iA; vC = iC; vSeed = iVel.x;
      vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
      if (abs(iA.w - 1.0) < 0.5) mv.xyz *= 1.0 - 0.006 / length(mv.xyz);
      if (abs(iA.w - 2.0) < 0.5) mv.xyz *= 1.0 - 0.009 / length(mv.xyz);
      #ifdef SPARK
        mv.xyz *= 1.0 - 0.008 / length(mv.xyz);
        vec3 vel = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
        float sp = length(vel.xy);
        vec2 dir = sp > 1e-6 ? vel.xy / sp : vec2(0.0, 1.0);
        float len = iA.x + sp * 0.022;
        mv.xy += dir * (position.y - 0.35) * len * 2.0 + vec2(dir.y, -dir.x) * position.x * iA.x * 1.5;
        vH = 1.0;
      #else
        float c = cos(iA.y), s = sin(iA.y);
        vec2 q = position.xy * iA.x * 2.0;
        float tall = abs(iA.w - 1.0) < 0.5 ? 1.9 : 1.0;
        q.y *= tall;
        vec2 r = tall > 1.0 ? q : vec2(c * q.x - s * q.y, s * q.x + c * q.y);
        mv.xy += r;
        if (tall > 1.0) mv.y += iA.x * 0.7;
        vH = iPos.y - uFloor + r.y;
      #endif
      gl_Position = projectionMatrix * mv;
    }`;

  const FRAG = {
    smoke: `
      uniform sampler2D uNoise; uniform float uFloor;
      varying vec2 vUv; varying vec4 vA; varying vec4 vC; varying float vH; varying float vSeed;
      ${OUT}
      void main() {
        vec2 n1 = texture2D(uNoise, vUv * 0.22 + vSeed + vC.w * 0.08).rg;
        vec2 n2 = texture2D(uNoise, vUv * 0.55 - vSeed * 3.1 - vC.w * 0.12).rg;
        float r = length(vUv) + (n1.r - 0.5) * 0.75 + (n2.g - 0.5) * 0.4;
        float a = (1.0 - smoothstep(0.2, 0.98, r)) * (1.0 - smoothstep(0.8, 1.0, length(vUv))) * vA.z;
        a *= smoothstep(-0.0002, vA.x * 0.75, vH);
        a *= 0.55 + 0.75 * n2.r;
        if (a < 0.004) discard;
        vec3 n = normalize(vec3(vUv + (vec2(n1.r, n1.g) - 0.5) * 0.9, sqrt(max(0.0, 1.0 - dot(vUv, vUv))) + 0.2));
        vec3 L = normalize((viewMatrix * vec4(0.34, 0.58, 0.34, 0.0)).xyz);
        float lit = 0.42 + 0.75 * max(0.0, dot(n, L) * 0.6 + 0.4);
        duelOut(vC.rgb * lit, clamp(a, 0.0, 1.0), 1.0);
      }`,
    glow: `
      uniform sampler2D uNoise;
      varying vec2 vUv; varying vec4 vA; varying vec4 vC; varying float vH; varying float vSeed;
      ${OUT}
      void main() {
        float kind = floor(vA.w + 0.5), age = vC.w, a = 0.0, occ = 0.0;
        vec3 col = vC.rgb;
        float d = length(vUv);
        if (kind == 0.0) {                       /* ember / mote */
          a = exp(-d * d * 9.0) + exp(-d * d * 2.2) * 0.22;
          col = mix(vC.rgb * 1.3, vC.rgb * 2.2 + vec3(0.5), exp(-d * d * 24.0));
        } else if (kind == 1.0) {                /* tongue of flame */
          vec2 p = vUv;
          float n = texture2D(uNoise, vec2(p.x * 0.3 + vSeed, p.y * 0.2 - age * 0.75)).r;
          float m = texture2D(uNoise, vec2(p.x * 0.75 - vSeed * 2.0, p.y * 0.5 - age * 1.5)).g;
          p.x += (n - 0.5) * (0.5 + 0.8 * max(0.0, p.y + 0.3));
          float w = mix(0.78, 0.04, smoothstep(-0.35, 0.95, p.y));
          float body = 1.0 - smoothstep(0.1, 1.0, abs(p.x) / max(w, 0.02));
          body *= smoothstep(-1.0, -0.3, p.y) * (1.0 - smoothstep(0.55, 1.0, p.y));
          float t = body * (0.2 + 1.7 * m * n + 0.3 * m) - age * 0.45;
          a = smoothstep(0.03, 0.5, t);
          float heat = clamp(t * 1.25 - age * 0.55 - (p.y + 0.4) * 0.22, 0.0, 1.0);
          col = mix(vec3(0.32, 0.012, 0.0), vec3(1.5, 0.17, 0.004), smoothstep(0.0, 0.35, heat));
          col = mix(col, vec3(2.9, 0.9, 0.06), smoothstep(0.35, 0.7, heat));
          col = mix(col, vec3(3.4, 2.0, 0.55), smoothstep(0.75, 1.0, heat));
          occ = 0.82;
        } else if (kind == 2.0) {                /* halo */
          float ang = atan(vUv.y, vUv.x);
          float ray = texture2D(uNoise, vec2(ang * 0.6 + vSeed, age * 0.3)).g;
          a = exp(-d * d * 14.0) + exp(-d * d * 3.4) * (0.2 + 0.45 * ray * ray);
          a *= 1.0 - smoothstep(0.75, 1.0, d);
          col = mix(vC.rgb * 1.2, vec3(2.0, 1.6, 1.1), exp(-d * d * 30.0) * 0.8);
          occ = 0.35;
        } else {                                 /* flake of ash with a glowing rim */
          vec2 p = vUv * vec2(1.0, 1.0 + 0.8 * abs(sin(age * 9.0 + vSeed * 20.0)));
          float n = texture2D(uNoise, vUv * 0.4 + vSeed).g;
          float r = length(p) + (n - 0.5) * 1.1;
          a = 1.0 - smoothstep(0.5, 0.68, r);
          float hot = smoothstep(0.32, 0.6, r) * (1.0 - smoothstep(0.02, 0.32, age)) * step(0.55, fract(vSeed * 7.0));
          col = mix(vec3(0.05, 0.042, 0.038) * (0.5 + fract(vSeed * 13.0) * 1.6), vC.rgb * 2.4, hot);
          occ = 0.95 - hot * 0.5;
        }
        a *= vA.z;
        if (a < 0.004) discard;
        duelOut(col, clamp(a, 0.0, 1.0), occ);
      }`,
    spark: `
      varying vec2 vUv; varying vec4 vA; varying vec4 vC; varying float vH; varying float vSeed;
      ${OUT}
      void main() {
        float along = vUv.y * 0.5 + 0.5;
        float a = exp(-vUv.x * vUv.x * 5.0) * smoothstep(0.0, 0.75, along) * (1.0 - smoothstep(0.86, 1.0, along)) * vA.z;
        if (a < 0.004) discard;
        vec3 col = mix(vec3(1.4, 0.3, 0.02), vec3(4.2, 2.2, 0.55), along * (1.0 - vC.w));
        duelOut(col * mix(vec3(1.0), vC.rgb, 0.3), clamp(a, 0.0, 1.0), 0.15);
      }`
  };

  function premultiplied(THREE, params) {
    return new THREE.ShaderMaterial(Object.assign({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation
    }, params));
  }

  /* A fixed pool of particles; live ones are kept at the front. `make` gives
     back one reused record to fill, so nothing is allocated while running. */
  function createPool(max) {
    const list = [];
    for (let i = 0; i < max; i += 1) {
      list.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, s0: 0, s1: 0, rot: 0, spin: 0, r: 1, g: 1, b: 1, a: 1, kind: 0, seed: 0, drag: 0, grav: 0, fade: 0.1, anchor: -1, lig: 0, bounce: 0, once: 0 });
    }
    const pool = {
      list: list,
      count: 0,
      next: 0,
      make() {
        let p;
        if (pool.count < max) { p = list[pool.count]; pool.count += 1; } else { p = list[pool.next]; pool.next = (pool.next + 1) % max; }
        p.age = 0; p.drag = 0; p.grav = 0; p.anchor = -1; p.spin = 0; p.rot = 0; p.a = 1; p.lig = 0; p.bounce = 0; p.kind = 0; p.fade = 0.1; p.once = 0;
        p.vx = p.vy = p.vz = 0;
        return p;
      },
      kill(i) {
        const dead = list[i];
        pool.count -= 1;
        list[i] = list[pool.count];
        list[pool.count] = dead;
      },
      clear() { pool.count = 0; pool.next = 0; }
    };
    return pool;
  }

  /* Camera facing particles of one look ('smoke', 'glow' or 'spark'). */
  function createBillboards(THREE, max, look, noise, order) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    const attr = (name, n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    const iPos = attr('iPos', 3);
    const iVel = attr('iVel', 3);
    const iA = attr('iA', 4);
    const iC = attr('iC', 4);
    const material = premultiplied(THREE, {
      vertexShader: VERT,
      fragmentShader: FRAG[look],
      defines: look === 'spark' ? { SPARK: '' } : {},
      uniforms: { uNoise: { value: noise }, uFloor: { value: 0 } }
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = order;
    const pool = createPool(max);

    function step(dt, floor, anchors) {
      for (let i = pool.count - 1; i >= 0; i -= 1) {
        const p = pool.list[i];
        if (p.once) { if (dt > 0 && p.once++ > 1) pool.kill(i); continue; }
        p.age += dt;
        if (p.age >= p.life) { pool.kill(i); continue; }
        const keep = p.drag ? Math.exp(-p.drag * dt) : 1;
        p.vx *= keep; p.vz *= keep; p.vy = p.vy * keep - p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.rot += p.spin * dt;
        if (p.bounce && p.y < floor && p.vy < 0) { p.y = floor; p.vy *= -p.bounce; p.vx *= 0.65; p.vz *= 0.65; }
        else if (p.grav > 0 && p.y < floor) { p.y = floor; p.vx *= keep * 0.5; p.vz *= 0.5; p.vy = 0; p.spin = 0; }
      }
      for (let i = 0; i < pool.count; i += 1) {
        const p = pool.list[i];
        const k = p.once ? 0 : p.age / p.life;
        const anchored = p.anchor >= 0 && anchors;
        /* Anchored particles stay on their spot of the body; x/y/z is then the drift from it. */
        const o = p.anchor * 3;
        iPos.array[i * 3] = p.x + (anchored ? anchors[o] : 0);
        iPos.array[i * 3 + 1] = p.y + (anchored ? anchors[o + 1] : 0);
        iPos.array[i * 3 + 2] = p.z + (anchored ? anchors[o + 2] : 0);
        iVel.array[i * 3] = look === 'spark' ? p.vx : p.seed;
        iVel.array[i * 3 + 1] = p.vy;
        iVel.array[i * 3 + 2] = p.vz;
        const grown = 1 - (1 - k) * (1 - k);
        iA.array[i * 4] = p.s0 + (p.s1 - p.s0) * grown;
        iA.array[i * 4 + 1] = p.rot;
        iA.array[i * 4 + 2] = p.once ? p.a : p.a * Math.min(1, p.age / (p.life * p.fade + 1e-4)) * (1 - smooth(0.55, 1, k));
        iA.array[i * 4 + 3] = p.kind;
        iC.array[i * 4] = p.r; iC.array[i * 4 + 1] = p.g; iC.array[i * 4 + 2] = p.b; iC.array[i * 4 + 3] = k;
      }
      geometry.instanceCount = pool.count;
      mesh.visible = pool.count > 0;
      if (pool.count) { iPos.needsUpdate = iVel.needsUpdate = iA.needsUpdate = iC.needsUpdate = true; }
    }

    return {
      mesh: mesh,
      material: material,
      pool: pool,
      step: step,
      clear() { pool.clear(); geometry.instanceCount = 0; mesh.visible = false; },
      dispose() { geometry.dispose(); quad.dispose(); material.dispose(); }
    };
  }

  /* ---- victim shader: charring and burning away -------------------------- */

  const BURN_VERT = `
    uniform vec4 uDBox;
    varying vec3 vDQ;`;
  const BURN_FRAG = `
    uniform float uDBurn; uniform float uDChar; uniform vec3 uDRim; uniform vec4 uDBox;
    varying vec3 vDQ;
    float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float dNoise(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    /* How long a spot survives: hands, feet and head go first. */
    float dField(vec3 q) {
      float ext = clamp(length(vec3(q.x, max(abs(q.y - 0.52) - 0.14, 0.0), q.z)) / 0.4, 0.0, 1.0);
      float n = dNoise(q * 11.0) * 0.65 + dNoise(q * 29.0) * 0.35;
      return clamp((1.0 - ext) * 0.5 + (n - 0.5) * 1.1 + 0.25, 0.0, 1.0);
    }`;

  function patchBurn(shader, uniforms, depthOnly) {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + BURN_VERT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vDQ = (position - uDBox.xyz) * uDBox.w;');
    let frag = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + BURN_FRAG)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float dEdge = 1.0;
        if (uDBurn > -0.5) { dEdge = dField(vDQ) - uDBurn; if (dEdge < 0.0) discard; }`);
    if (!depthOnly) {
      frag = frag.replace('#include <color_fragment>', `#include <color_fragment>
        float dCrack = 0.0;
        if (uDChar > 0.0) {
          float n = dNoise(vDQ * 17.0) * 0.6 + dNoise(vDQ * 43.0) * 0.4;
          float k = clamp(uDChar * 1.7 - n * 0.7, 0.0, 1.0);
          float ridge = 1.0 - abs(dNoise(vDQ * 14.0 + 7.0) * 2.0 - 1.0);
          float ridge2 = 1.0 - abs(dNoise(vDQ * 31.0) * 2.0 - 1.0);
          dCrack = max(smoothstep(0.945, 0.995, ridge), smoothstep(0.955, 0.998, ridge2) * 0.8) * k * smoothstep(0.45, 0.7, dNoise(vDQ * 6.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.009, 0.008) + diffuseColor.rgb * 0.05, k * 0.96);
        }
        if (uDBurn > 0.0) diffuseColor.rgb *= 0.12 + 0.88 * smoothstep(0.02, 0.2, dEdge);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (dCrack > 0.0) totalEmissiveRadiance += vec3(1.5, 0.24, 0.012) * dCrack;
        if (uDBurn > 0.0) {
          float rim = 1.0 - smoothstep(0.0, 0.045, dEdge);
          totalEmissiveRadiance += uDRim * (rim * rim * 4.5) + vec3(2.4, 1.3, 0.4) * (1.0 - smoothstep(0.0, 0.009, dEdge));
        }`);
    }
    shader.fragmentShader = frag;
  }

  /* The same field on the CPU, to let ash lift off where the surface goes. */
  function fieldAt(x, y, z) {
    const fract = (v) => v - Math.floor(v);
    const hash = (a, b, c) => {
      const px = fract(a * 0.3183099 + 0.1) * 17;
      const py = fract(b * 0.3183099 + 0.1) * 17;
      const pz = fract(c * 0.3183099 + 0.1) * 17;
      return fract(px * py * pz * (px + py + pz));
    };
    const noise = (a, b, c) => {
      const i = Math.floor(a);
      const j = Math.floor(b);
      const k = Math.floor(c);
      const u = smooth(0, 1, a - i);
      const v = smooth(0, 1, b - j);
      const w = smooth(0, 1, c - k);
      const lerp = (p, q, t) => p + (q - p) * t;
      return lerp(lerp(lerp(hash(i, j, k), hash(i + 1, j, k), u), lerp(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
        lerp(lerp(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), lerp(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w);
    };
    const ext = clamp(Math.hypot(x, Math.max(Math.abs(y - 0.52) - 0.14, 0), z) / 0.4, 0, 1);
    const n = noise(x * 11, y * 11, z * 11) * 0.65 + noise(x * 29, y * 29, z * 29) * 0.35;
    return clamp((1 - ext) * 0.5 + (n - 0.5) * 1.1 + 0.25, 0, 1);
  }

  /* ---- surfaces ----------------------------------------------------------- */

  /* Everything is made once per effects instance; `own` collects what has to be disposed. */
  function createSurfaces(THREE, noise, own, sizes) {
    const count = sizes.decals;

    /* splats and pools: flat decals with an irregular edge and a wet meniscus */
    const decalGeometry = own(new THREE.PlaneGeometry(2, 2));
    decalGeometry.rotateX(-Math.PI / 2);
    const decalData = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    decalData.setUsage(THREE.DynamicDrawUsage);
    decalGeometry.setAttribute('iData', decalData);
    const decalMaterial = own(new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.13, metalness: 0, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 1.1
    }));
    decalMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uNoise = { value: noise };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 iData; varying vec4 vData; varying vec2 vP; varying vec3 vTx; varying vec3 vTz;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vData = iData; vP = position.xz;
          vTx = normalize((modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
          vTz = normalize((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uNoise; varying vec4 vData; varying vec2 vP; varying vec3 vTx; varying vec3 vTz;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float seed = vData.x, pool = vData.y, grow = vData.w;
          float ang = atan(vP.y, vP.x);
          vec2 ring = vec2(cos(ang), sin(ang));
          float n1 = texture2D(uNoise, ring * 0.11 + seed).r;
          float n2 = texture2D(uNoise, ring * 0.24 - seed * 1.7).r;
          float finger = pow(texture2D(uNoise, ring * (pool > 0.5 ? 0.2 : 0.3) + seed * 2.3).r, 3.0);
          float wob = texture2D(uNoise, vP * 0.22 + seed).r;
          float edge = pool > 0.5
            ? 0.46 + 0.36 * n1 + 0.14 * n2 + 0.26 * finger * smoothstep(0.2, 0.9, grow) + (wob - 0.5) * 0.14
            : 0.47 + 0.38 * n1 + 0.08 * n2 + 0.45 * finger;
          float r = length(vP);
          float d = edge - r;
          if (pool < 0.5) {
            /* small satellite drops thrown ahead of the splat */
            vec4 g = texture2D(uNoise, vP * 1.6 + seed * 5.0);
            float sat = smoothstep(0.79, 0.86, g.g) * smoothstep(0.05, 0.3, vP.x) * (1.0 - smoothstep(0.8, 1.0, r));
            d = max(d, sat * 0.2 - 0.03);
          }
          float soft = max(0.02, fwidth(d));
          float cover = smoothstep(-0.4 * soft, 1.2 * soft, d) * (1.0 - smoothstep(0.94, 1.0, max(abs(vP.x), abs(vP.y))));
          if (cover * vData.z < 0.01) discard;
          float rimk = 1.0 - smoothstep(0.02, 0.26, d);
          diffuseColor.rgb *= (1.0 - 0.45 * rimk) * (0.82 + 0.36 * texture2D(uNoise, vP * 0.5 - seed).r);
          diffuseColor.a = cover * vData.z * mix(0.93, 0.98, pool);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            /* meniscus: the surface drops towards the rim, which catches the light. The slope is
               computed per pixel; screen derivatives glitter in 2x2 blocks under the spot. */
            float rimW = pool > 0.5 ? 0.2 : 0.32;
            float q = clamp(d / rimW, 0.0, 1.0);
            vec2 slope = -vP / max(r, 0.001) * 6.0 * q * (1.0 - q) / rimW;
            vec2 at = vP * 0.45 + seed * 3.0;
            float h0 = texture2D(uNoise, at).r;
            slope += vec2(texture2D(uNoise, at + vec2(0.014, 0.0)).r - h0, texture2D(uNoise, at + vec2(0.0, 0.014)).r - h0)
              / 0.031 * (pool > 0.5 ? 0.28 : 0.5);
            slope *= pool > 0.5 ? 0.035 : 0.14;
            normal = normalize(normal - slope.x * vTx - slope.y * vTz);
          }`);
    };
    decalMaterial.customProgramCacheKey = () => 'chess-duel-decal';
    const decalMesh = new THREE.InstancedMesh(decalGeometry, decalMaterial, count);
    decalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    decalMesh.receiveShadow = true;
    /* shock ring on the board */
    const shockMaterial = own(premultiplied(THREE, {
      uniforms: { uNoise: { value: noise }, uK: { value: 0 }, uSeed: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D uNoise; uniform float uK; uniform float uSeed; varying vec2 vP;
        ${OUT}
        void main() {
          float r = length(vP), ang = atan(vP.y, vP.x);
          vec2 ring = vec2(cos(ang), sin(ang));
          float n = texture2D(uNoise, ring * 0.35 + uSeed).r;
          float m = texture2D(uNoise, vP * 0.9 + uSeed - uK * 0.1).g;
          float front = 0.2 + 0.72 * (1.0 - pow(1.0 - uK, 3.0)) + (n - 0.5) * 0.16;
          float band = smoothstep(front - 0.34, front, r) * (1.0 - smoothstep(front, front + 0.05, r));
          float a = band * band * (0.15 + 0.9 * m) * pow(1.0 - uK, 1.4) * (1.0 - smoothstep(0.9, 1.0, r));
          if (a < 0.004) discard;
          duelOut(mix(vec3(0.24, 0.18, 0.12), vec3(0.9, 0.66, 0.4), smoothstep(front - 0.07, front, r) * (1.0 - uK)), clamp(a, 0.0, 0.7), 0.85);
        }`
    }));
    const shockMesh = new THREE.Mesh(decalGeometry.clone(), shockMaterial);
    own(shockMesh.geometry);

    /* column of light: two soft shells and a spot on the board */
    const beamGeometry = own((() => {
      const g = new THREE.BufferGeometry();
      const pos = [];
      const nrm = [];
      const uv = [];
      const idx = [];
      const seg = 32;
      [1, 0.5].forEach((radius, shell) => {
        const base = pos.length / 3;
        for (let i = 0; i <= seg; i += 1) {
          const a = i / seg * Math.PI * 2;
          for (let j = 0; j <= 1; j += 1) {
            pos.push(Math.cos(a) * radius * (j ? 0.75 : 1), j, Math.sin(a) * radius * (j ? 0.75 : 1));
            nrm.push(Math.cos(a), 0, Math.sin(a));
            uv.push(i / seg + shell * 0.37, j);
          }
          if (i < seg) { const k = base + i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
        }
      });
      const centre = pos.length / 3;
      pos.push(0, 0.002, 0); nrm.push(0, 0, 0); uv.push(0, 0);
      for (let i = 0; i <= seg; i += 1) {
        const a = i / seg * Math.PI * 2;
        pos.push(Math.cos(a) * 1.7, 0.002, Math.sin(a) * 1.7); nrm.push(0, 0, 0); uv.push(1, 0);
        if (i < seg) idx.push(centre, centre + 2 + i, centre + 1 + i);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return g;
    })());
    const beamMaterial = own(premultiplied(THREE, {
      side: THREE.DoubleSide,
      uniforms: { uNoise: { value: noise }, uT: { value: 0 }, uA: { value: 0 }, uColor: { value: new THREE.Color() } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vFlat;
        void main() {
          vUv = uv; vFlat = dot(normal, normal) < 0.5 ? 1.0 : 0.0;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelViewMatrix) * vec3(normal.x, 0.0, normal.z + vFlat)); vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uT; uniform float uA; uniform vec3 uColor;
        varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vFlat;
        ${OUT}
        void main() {
          float a;
          if (vFlat > 0.5) {
            a = pow(max(0.0, 1.0 - vUv.x), 2.0) * 0.42;
          } else {
            float facing = abs(dot(normalize(vN), normalize(vV)));
            float ray = texture2D(uNoise, vec2(vUv.x * 2.0, vUv.y * 0.12 + uT * 0.12)).r;
            float ray2 = texture2D(uNoise, vec2(vUv.x * 5.0 - uT * 0.05, vUv.y * 0.2 + uT * 0.3)).g;
            a = pow(facing, 3.0) * (0.06 + 0.55 * ray * ray + 0.25 * ray2 * ray2);
            a *= (1.0 - smoothstep(0.35, 1.0, vUv.y)) * (0.65 + 0.35 * (1.0 - vUv.y));
          }
          a *= uA;
          if (a < 0.003) discard;
          duelOut(uColor * 1.15, clamp(a, 0.0, 1.0), 0.6);
        }`
    }));
    const beamMesh = new THREE.Mesh(beamGeometry, beamMaterial);

    /* ribbons: the magic swirl and the weapon trail share one shader */
    const ribbonShader = (trail) => own(premultiplied(THREE, {
      side: THREE.DoubleSide,
      uniforms: { uNoise: { value: noise }, uT: { value: 0 }, uColor: { value: new THREE.Color() } },
      defines: trail ? { TRAIL: '' } : {},
      vertexShader: `attribute float aAlpha; varying float vAlpha; varying vec2 vUv;
        void main() { vAlpha = aAlpha; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uT; uniform vec3 uColor; varying float vAlpha; varying vec2 vUv;
        ${OUT}
        void main() {
          #ifdef TRAIL
            float edge = pow(vUv.y, 2.5);
            float streak = texture2D(uNoise, vec2(vUv.x * 0.3, vUv.y * 1.7)).g;
            float a = vAlpha * (0.04 + edge * 0.45) * (0.5 + 0.9 * streak);
            if (a < 0.003) discard;
            duelOut(vec3(0.66, 0.74, 0.86) * (0.8 + edge), clamp(a, 0.0, 0.6), 0.5);
          #else
            float across = abs(vUv.y - 0.5) * 2.0;
            float wisp = texture2D(uNoise, vec2(vUv.x * 1.3 - uT * 0.9, vUv.y * 0.45)).r;
            float fine = texture2D(uNoise, vec2(vUv.x * 3.0 - uT * 1.7, vUv.y * 1.4)).g;
            float core = exp(-pow((vUv.y - 0.5 - (wisp - 0.5) * 0.5) * 7.0, 2.0));
            float a = vAlpha * (core * (0.45 + wisp) + (1.0 - across) * smoothstep(0.35, 0.8, fine) * 0.55);
            if (a < 0.003) discard;
            vec3 col = mix(uColor * 0.95, uColor * 1.6 + vec3(0.35), core * core * smoothstep(0.62, 0.9, fine));
            duelOut(col, clamp(a * 1.6, 0.0, 1.0), 0.9);
          #endif
        }`
    }));
    function ribbonMesh(strips, segments, material) {
      const count = strips * (segments + 1) * 2;
      const geometry = own(new THREE.BufferGeometry());
      const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
      const alpha = new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
      const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
      const idx = [];
      for (let s = 0; s < strips; s += 1) {
        for (let i = 0; i <= segments; i += 1) {
          const k = s * (segments + 1) * 2 + i * 2;
          uv.array.set([i / segments + s * 0.31, 0, i / segments + s * 0.31, 1], k * 2);
          if (i < segments) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      }
      geometry.setAttribute('position', position);
      geometry.setAttribute('aAlpha', alpha);
      geometry.setAttribute('uv', uv);
      geometry.setIndex(idx);
      const mesh = new THREE.Mesh(geometry, material);
      return { mesh: mesh, position: position, alpha: alpha };
    }
    return {
      decalData: decalData, decalMesh: decalMesh, shockMaterial: shockMaterial, shockMesh: shockMesh,
      beamMaterial: beamMaterial, beamMesh: beamMesh, ribbonShader: ribbonShader, ribbonMesh: ribbonMesh
    };
  }

  window.ChessDuelKit = {
    GRAVITY: GRAVITY, clamp: clamp, smooth: smooth, random: makeRandom, noiseTexture: makeNoiseTexture,
    pool: createPool, billboards: createBillboards, patchBurn: patchBurn, fieldAt: fieldAt, surfaces: createSurfaces
  };
})();
