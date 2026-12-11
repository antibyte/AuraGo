// WasBas real 3D picking, projection and particles (P6 Part 0 §7.3, §7.5). Classic script, loaded on demand for the
// real runtime only, after three-core.iife.js and gfx3d-render.js. It touches no DOM at load time. R.g3dFx:
//   - pick(g, camRec, x, y, w, h) casts a ray through pixel x, y of a w x h screen with the camera the renderer draws
//     with (R.g3dRender.viewCamera) and returns the nearest hit {obj, point} among the visible, pickable meshes, or
//     null. EntityPickable covers an entity's meshes down to the next entity with its own handle (CR-C5); points and
//     emitters are never pickable.
//   - project(camRec, x, y, z, w, h) is the screen pixel of a world point; a point behind the camera gives -1, -1.
//   - createEmitter(max, texture), configure(rec, field, values) and burst(rec, n) run additive particles in world
//     space. They start at the emitter's world position along its world +Y inside the spread cone at speed ±20 %,
//     blend colour and size from start to end, fade in over the first 10 % of their life and out over the last
//     20 %. Sizes are metres. Each emitter draws from its own mulberry32 stream, seeded with its handle. A texture
//     replaces the soft round dot, image row 0 on top.
//   - createPoints(size) and addPoint(rec, x, y, z, color) build a point cloud in the entity's own space with a round
//     sprite made here; size is in screen pixels (CR-C5).
//   - advance(g, dt) ages, moves and spawns the particles of g's emitters before a frame.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const D2R = Math.PI / 180;
  const SPEED_JITTER = 0.2;
  const FADE_IN = 0.1;
  const FADE_OUT = 0.2;
  const STEP_MAX = 0.25;
  const CLOUD_START = 256;
  const SPRITE_SIZE = 64;
  const SPRITE_CORE = 0.7;

  // Particles are world-space points. A size in metres becomes pixels as three's PointsMaterial computes it:
  // size * projectionMatrix[1][1] * (viewport height / 2), divided by the view depth for a perspective camera.
  const EMITTER_VERTEX = [
    'attribute vec4 aColor;',
    'attribute float aSize;',
    'uniform float uScale;',
    'varying vec4 vColor;',
    'void main() {',
    '  vColor = aColor;',
    '  vec4 mv = viewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float px = aSize * projectionMatrix[1][1] * uScale;',
    '  gl_PointSize = isOrthographic ? px : px / max(-mv.z, 0.001);',
    '}',
  ].join('\n');

  // A soft round dot, (1 - d)^2 towards the rim, or the emitter's texture. The colour is linear; the blending is
  // additive, so the alpha scales the light a particle adds.
  const EMITTER_FRAGMENT = [
    '#ifdef WB_SPRITE',
    'uniform sampler2D uSprite;',
    '#endif',
    'varying vec4 vColor;',
    'void main() {',
    '#ifdef WB_SPRITE',
    '  vec4 t = texture2D(uSprite, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));',
    '  gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);',
    '#else',
    '  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;',
    '  if (d >= 1.0) discard;',
    '  float a = (1.0 - d) * (1.0 - d);',
    '  gl_FragColor = vec4(vColor.rgb, vColor.a * a);',
    '#endif',
    '}',
  ].join('\n');

  // emitters maps an emitter's Points object to its particle state, clouds a point cloud's to its fill.
  const emitters = new WeakMap();
  const clouds = new WeakMap();
  let shared = null;

  // kit returns the shared three helpers, made on first use (three is loaded by then).
  function kit() {
    if (!shared) {
      const THREE = globalThis.WasBasThree;
      shared = {
        THREE: THREE,
        ray: new THREE.Raycaster(),
        ndc: new THREE.Vector2(),
        v: new THREE.Vector3(),
        axis: new THREE.Vector3(),
        u: new THREE.Vector3(),
        w: new THREE.Vector3(),
        color: new THREE.Color(),
        viewport: new THREE.Vector4(),
        sprite: null,
      };
    }
    return shared;
  }

  // mulberry32 is the generator of scripts/wasbas/node-host.mjs: floats in [0, 1).
  function mulberry32(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      let z = state;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
  }

  // collect adds the visible meshes below obj whose nearest registered record (obj's own, else the inherited flag)
  // is pickable.
  function collect(g, obj, pickable, list) {
    if (!obj.visible) return;
    let on = pickable;
    const h = g.handleOf.get(obj);
    if (h !== undefined) {
      const rec = g.entities.get(h);
      if (rec) on = rec.pickable;
    }
    if (on && obj.isMesh) list.push(obj);
    for (const child of obj.children) collect(g, child, on, list);
  }

  function pick(g, camRec, x, y, w, h) {
    const t = kit();
    g.scene.updateMatrixWorld();
    const cam = R.g3dRender.viewCamera(camRec, w, h);
    const list = [];
    collect(g, g.scene, true, list);
    if (list.length === 0) return null;
    t.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    t.ray.setFromCamera(t.ndc, cam);
    const hits = t.ray.intersectObjects(list, false);
    return hits.length > 0 ? { obj: hits[0].object, point: hits[0].point } : null;
  }

  function project(camRec, x, y, z, w, h) {
    const t = kit();
    const cam = R.g3dRender.viewCamera(camRec, w, h);
    t.v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    if (t.v.z >= 0) return { x: -1, y: -1 };
    t.v.applyMatrix4(cam.projectionMatrix);
    return { x: ((t.v.x + 1) / 2) * w, y: ((1 - t.v.y) / 2) * h };
  }

  function dynamic(THREE, count, itemSize) {
    return new THREE.BufferAttribute(new Float32Array(count * itemSize), itemSize).setUsage(THREE.DynamicDrawUsage);
  }

  // createEmitter is the Points object of CreateEmitter with room for max particles. Its settings start as
  // gfx3d.js's rec.emitter does: rate 0, life 1, speed 1, spread 0, no gravity, white, size 0.1.
  function createEmitter(max, texture) {
    const t = kit();
    const THREE = t.THREE;
    const geo = new THREE.BufferGeometry();
    const position = dynamic(THREE, max, 3);
    const color = dynamic(THREE, max, 4);
    const size = dynamic(THREE, max, 1);
    geo.setAttribute('position', position);
    geo.setAttribute('aColor', color);
    geo.setAttribute('aSize', size);
    geo.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      name: 'WasBasEmitter',
      uniforms: { uScale: { value: 1 }, uSprite: { value: texture || null } },
      vertexShader: EMITTER_VERTEX,
      fragmentShader: EMITTER_FRAGMENT,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    if (texture) material.defines = { WB_SPRITE: '' };
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    points.onBeforeRender = function (renderer) {
      renderer.getCurrentViewport(t.viewport);
      material.uniforms.uScale.value = t.viewport.w / 2;
    };
    emitters.set(points, {
      max: max,
      n: 0,
      rng: null,
      carry: 0,
      rate: 0,
      life: 1,
      speed: 1,
      spread: 0,
      gx: 0,
      gy: 0,
      gz: 0,
      c0: new THREE.Color(1, 1, 1),
      c1: new THREE.Color(1, 1, 1),
      s0: 0.1,
      s1: 0.1,
      pos: position.array,
      vel: new Float32Array(max * 3),
      age: new Float32Array(max),
      span: new Float32Array(max),
      geo: geo,
      position: position,
      color: color,
      size: size,
    });
    R.g3dRender.own(points, [geo, material]);
    return points;
  }

  // configure takes the values gfx3d.js checked: 'rate' [perSecond, life], 'motion' [speed, spread, gx, gy, gz],
  // 'look' [startColor, endColor, startSize, endSize]. Colours turn linear as three's Color.setHex makes them.
  function configure(rec, field, values) {
    const s = emitters.get(rec.obj);
    if (!s) return;
    if (field === 'rate') {
      s.rate = values[0];
      s.life = values[1];
    } else if (field === 'motion') {
      s.speed = values[0];
      s.spread = values[1];
      s.gx = values[2];
      s.gy = values[3];
      s.gz = values[4];
    } else if (field === 'look') {
      s.c0.setHex(values[0]);
      s.c1.setHex(values[1]);
      s.s0 = values[2];
      s.s1 = values[3];
    }
  }

  // spawn starts up to count particles at the emitter's world position, along its world +Y inside the spread cone,
  // uniform over the cone's cap. Each particle takes three numbers of the emitter's stream.
  function spawn(s, rec, count) {
    const n = Math.min(count, s.max - s.n);
    if (!(n > 0)) return;
    const t = kit();
    if (!s.rng) s.rng = mulberry32(rec.h);
    const rng = s.rng;
    const e = rec.obj.matrixWorld.elements;
    const axis = t.axis.set(e[4], e[5], e[6]).normalize();
    const side = Math.abs(axis.x) < 0.9;
    const u = t.u.set(side ? 1 : 0, side ? 0 : 1, 0);
    const w = t.w.crossVectors(axis, u).normalize();
    u.crossVectors(w, axis);
    const cosMax = Math.cos(s.spread * D2R);
    for (let c = 0; c < n; c++) {
      const i = s.n++;
      const cosT = 1 - rng() * (1 - cosMax);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rng() * 2 * Math.PI;
      const v = s.speed * (1 - SPEED_JITTER + 2 * SPEED_JITTER * rng());
      const a = sinT * Math.cos(phi);
      const b = sinT * Math.sin(phi);
      const j = 3 * i;
      s.pos[j] = e[12];
      s.pos[j + 1] = e[13];
      s.pos[j + 2] = e[14];
      s.vel[j] = (axis.x * cosT + u.x * a + w.x * b) * v;
      s.vel[j + 1] = (axis.y * cosT + u.y * a + w.y * b) * v;
      s.vel[j + 2] = (axis.z * cosT + u.z * a + w.z * b) * v;
      s.age[i] = 0;
      s.span[i] = s.life;
    }
  }

  function burst(rec, count) {
    const s = emitters.get(rec.obj);
    if (!s) return;
    rec.obj.updateWorldMatrix(true, false);
    spawn(s, rec, count);
  }

  // kill moves the last live particle into slot i.
  function kill(s, i) {
    const last = --s.n;
    if (i === last) return;
    const j = 3 * i;
    const l = 3 * last;
    for (let c = 0; c < 3; c++) {
      s.pos[j + c] = s.pos[l + c];
      s.vel[j + c] = s.vel[l + c];
    }
    s.age[i] = s.age[last];
    s.span[i] = s.span[last];
  }

  // stepEmitter ages and moves the particles by dt under gravity, then spawns rate * dt new ones (the fraction carries
  // over to the next frame).
  function stepEmitter(s, rec, dt) {
    const dvx = s.gx * dt;
    const dvy = s.gy * dt;
    const dvz = s.gz * dt;
    let i = 0;
    while (i < s.n) {
      s.age[i] += dt;
      if (s.age[i] >= s.span[i]) {
        kill(s, i);
        continue;
      }
      const j = 3 * i;
      s.vel[j] += dvx;
      s.vel[j + 1] += dvy;
      s.vel[j + 2] += dvz;
      s.pos[j] += s.vel[j] * dt;
      s.pos[j + 1] += s.vel[j + 1] * dt;
      s.pos[j + 2] += s.vel[j + 2] * dt;
      i++;
    }
    if (s.rate > 0) {
      s.carry += s.rate * dt;
      const due = Math.floor(s.carry);
      s.carry -= due;
      spawn(s, rec, due);
    }
  }

  function upload(attr, count) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * attr.itemSize);
    attr.needsUpdate = true;
  }

  // write fills colour, fade and size for the live particles and uploads only that part of the buffers.
  function write(s) {
    const col = s.color.array;
    const size = s.size.array;
    for (let i = 0; i < s.n; i++) {
      const f = s.span[i] > 0 ? s.age[i] / s.span[i] : 1;
      const j = 4 * i;
      col[j] = s.c0.r + (s.c1.r - s.c0.r) * f;
      col[j + 1] = s.c0.g + (s.c1.g - s.c0.g) * f;
      col[j + 2] = s.c0.b + (s.c1.b - s.c0.b) * f;
      col[j + 3] = Math.min(1, f / FADE_IN) * Math.min(1, (1 - f) / FADE_OUT);
      size[i] = s.s0 + (s.s1 - s.s0) * f;
    }
    s.geo.setDrawRange(0, s.n);
    if (s.n === 0) return;
    upload(s.position, s.n);
    upload(s.color, s.n);
    upload(s.size, s.n);
  }

  // advance steps every live emitter of g; a long pause counts as at most a quarter second.
  function advance(g, dt) {
    const d = Math.min(STEP_MAX, Math.max(0, dt || 0));
    for (const rec of g.entities.values()) {
      if (rec.kind !== 'emitter') continue;
      const s = emitters.get(rec.obj);
      if (!s) continue;
      rec.obj.updateWorldMatrix(true, false);
      stepEmitter(s, rec, d);
      write(s);
    }
  }

  // sprite is the shared white dot of the point clouds: opaque to 70 % of the radius, then a smooth edge. It lives
  // as long as the page and is never in g.owned.
  function sprite(THREE) {
    const t = kit();
    if (t.sprite) return t.sprite;
    const n = SPRITE_SIZE;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = ((x + 0.5) / n) * 2 - 1;
        const dy = ((y + 0.5) / n) * 2 - 1;
        const e = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy) - SPRITE_CORE) / (1 - SPRITE_CORE)));
        const j = 4 * (y * n + x);
        data[j] = 255;
        data[j + 1] = 255;
        data[j + 2] = 255;
        data[j + 3] = Math.round(255 * (1 - e * e * (3 - 2 * e)));
      }
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    t.sprite = tex;
    return tex;
  }

  function cloudGeometry(THREE, cap) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', dynamic(THREE, cap, 3));
    geo.setAttribute('color', dynamic(THREE, cap, 3));
    geo.setDrawRange(0, 0);
    return geo;
  }

  function createPoints(size) {
    const THREE = kit().THREE;
    const geo = cloudGeometry(THREE, CLOUD_START);
    const material = new THREE.PointsMaterial({ size: size, sizeAttenuation: false, map: sprite(THREE), vertexColors: true, transparent: true, depthWrite: false });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    clouds.set(points, { n: 0, cap: CLOUD_START });
    R.g3dRender.own(points, [geo, material]);
    return points;
  }

  // addPoint appends one point. A full cloud moves to a geometry of twice the room; the old one is freed at once
  // (a second dispose at run end does nothing).
  function addPoint(rec, x, y, z, color) {
    const c = clouds.get(rec.obj);
    if (!c) return;
    const t = kit();
    let geo = rec.obj.geometry;
    if (c.n === c.cap) {
      const bigger = cloudGeometry(t.THREE, c.cap * 2);
      bigger.attributes.position.array.set(geo.attributes.position.array);
      bigger.attributes.color.array.set(geo.attributes.color.array);
      geo.dispose();
      rec.obj.geometry = bigger;
      R.g3dRender.own(rec.obj, [bigger]);
      c.cap *= 2;
      geo = bigger;
    }
    const i = c.n++;
    t.color.setHex(color);
    geo.attributes.position.setXYZ(i, x, y, z);
    geo.attributes.color.setXYZ(i, t.color.r, t.color.g, t.color.b);
    geo.setDrawRange(0, c.n);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  R.g3dFx = {
    pick: pick,
    project: project,
    createEmitter: createEmitter,
    configure: configure,
    burst: burst,
    createPoints: createPoints,
    addPoint: addPoint,
    advance: advance,
  };
})();
