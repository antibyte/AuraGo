// The sky of the island: ray-marched cumulus and cirrus in two cross-faded panoramas, the dome with sun, moon and
// stars, and the light they give (environment map and horizon colour). Linear HDR; directions are world space.
//
// Including the sky in another shader:
//   Object.assign(material.uniforms, sky.panorama.uniforms);          // shared objects, they stay current
//   fragmentShader = sky.panorama.GLSL + mine;                        // then call skyRadiance(dir)
// and likewise sky.horizonUniforms + sky.horizonGLSL for skyHorizon(dir), the blurred colour of distant air.
import * as THREE from 'three';
import { TIERS, createScreen, createVolumes, pass } from './sysworld-sky-panorama.js';
import { seeded } from './sysworld-sky-field.js';
import {
  SKY_GLSL, HORIZON_GLSL, DOME_VERTEX, DOME_FRAGMENT, STAR_VERTEX, STAR_FRAGMENT, ENV_FRAGMENT, HORIZON_FRAGMENT,
} from './sysworld-sky-shaders.js';

const STARS = 2500, DUST = 4200;    // named stars, and the faint grain of the milky way
const CYCLE = 24;                // seconds between two panoramas of the drifting sky
const FADE = { drift: 10, phase: 2.2 };
const clamp01 = v => Math.min(1, Math.max(0, v));
const ramp = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function createStars(uniforms) {
  const rnd = seeded(20261221), total = STARS + DUST;
  const position = new Float32Array(total * 3), tint = new Float32Array(total * 3), size = new Float32Array(total * 2);
  const axis = new THREE.Vector3(.754, .571, .323).normalize(), v = new THREE.Vector3();
  const colours = [[.55, .70, 1], [.78, .87, 1], [1, .98, .95], [1, .97, .90], [1, .84, .58], [1, .66, .42]];
  // no two stars closer than about two thirds of a degree, or they read as one doubled dot
  const apart = Math.cos(.012);
  const crowded = i => {
    for (let j = 0; j < i; j++) {
      if (position[j * 3] * v.x + position[j * 3 + 1] * v.y + position[j * 3 + 2] * v.z > apart) return true;
    }
    return false;
  };
  for (let i = 0; i < total; i++) {
    const dust = i >= STARS;
    do {
      const y = rnd() * 1.02 - .02, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y);
      v.set(Math.cos(a) * r, y, Math.sin(a) * r);
    // the dust, and one star in four, crowd into the milky way
    } while (((dust || i % 4 === 0) && Math.abs(v.dot(axis)) > .02 + rnd() * rnd() * .3) || (!dust && crowded(i)));
    v.toArray(position, i * 3);
    // many faint, a handful bright
    const m = Math.pow(rnd(), 14), power = dust ? .025 + .07 * rnd() * rnd() : .035 + .45 * Math.pow(rnd(), 4) + 3.0 * m;
    const c = colours[Math.min(5, Math.floor(rnd() * 6))];
    tint.set([c[0] * power, c[1] * power, c[2] * power], i * 3);
    size.set([dust ? 1.3 : 1.35 + .9 * rnd() * rnd() + 8.5 * Math.sqrt(m), rnd()], i * 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aTint', new THREE.BufferAttribute(tint, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(size, 2));
  const material = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, uniforms, defines: { SW_WORLD: '' },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -10;
  points.userData.world = true;
  return points;
}

export function createSky({ renderer, quality = 'high', reduced = false }) {
  const started = performance.now();
  const tier = TIERS[quality] || TIERS.high;
  const screen = createScreen(renderer);
  const clearColor = new THREE.Color();
  screen.clear = target => {
    renderer.getClearColor(clearColor);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.setClearColor(clearColor, alpha);
  };

  // Every draw of this module goes through here, so the caller's renderer state survives it.
  function offscreen(fn) {
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const auto = renderer.autoClear, info = renderer.info.autoReset;
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    try { return fn(); } finally {
      renderer.autoClear = auto;
      renderer.info.autoReset = info;
      renderer.setRenderTarget(target, face, mip);
    }
  }


  const panoTarget = () => new THREE.WebGLRenderTarget(tier.width, tier.height, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  let front = panoTarget(), back = panoTarget();

  const colour = () => ({ value: new THREE.Vector3() });
  const uniforms = {
    uSkyZenith: colour(), uSkyMid: colour(), uSkyHorizon: colour(), uSkyAway: colour(), uSkyGlow: colour(),
    uSkySun: { value: new THREE.Vector3(0, 1, 0) }, uSkyLit: colour(), uSkyShade: colour(), uSkyRim: colour(), uSkyLining: colour(), uSkyWarm: { value: 0 }, uSkyNight: { value: 0 }, uSkyOvercast: { value: 0 },
    uSkyPanoA: { value: front.texture }, uSkyPanoB: { value: back.texture }, uSkyBlend: { value: 0 }, uSkyShift: { value: new THREE.Vector2() },
  };
  const domeUniforms = {
    ...uniforms, uNoise: { value: null }, uDetail: { value: null }, uSkyDisc: colour(),
    uSkyMoon: { value: 0 }, uSkyStars: { value: 0 }, uSkyTime: { value: 0 }, uSkyTexel: { value: new THREE.Vector2(1 / tier.width, 1 / tier.height) },
  };

  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const domeMaterial = new THREE.ShaderMaterial({
    vertexShader: DOME_VERTEX, fragmentShader: DOME_FRAGMENT, uniforms: domeUniforms, defines: { SW_WORLD: '' },
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(triangle, domeMaterial);
  mesh.name = 'sysworld-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;           // after the opaque world, so hidden sky costs nothing
  mesh.userData.world = true;
  const stars = createStars({ ...uniforms, uSkyStars: domeUniforms.uSkyStars, uSkyTime: domeUniforms.uSkyTime, uSkyPixel: { value: 1 } });
  mesh.add(stars);

  // Light for the scene.
  const envSource = new THREE.WebGLRenderTarget(tier.env, tier.env / 2, { type: THREE.HalfFloatType, depthBuffer: false });
  envSource.texture.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget = null;
  const envMaterial = pass(ENV_FRAGMENT, { ...uniforms, uSea: colour(), uLand: colour() });
  const horizon = new THREE.WebGLRenderTarget(64, 32, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  const horizonMaterial = pass(HORIZON_FRAGMENT, { ...uniforms, uTaps: { value: 48 } });

  // Start every compilation before the first draw waits for one (KHR_parallel_shader_compile).
  const warm = materials => {
    const scene = new THREE.Scene();
    for (const material of [...materials, envMaterial, horizonMaterial]) scene.add(new THREE.Mesh(screen.geometry, material));
    renderer.setRenderTarget(envSource);
    renderer.compile(scene, new THREE.Camera());
  };
  const volumes = offscreen(() => createVolumes(screen, tier, warm));
  const painter = volumes.painter;
  domeUniforms.uNoise.value = volumes.noise.texture;
  domeUniforms.uDetail.value = volumes.detail.texture;
  const volumeMs = performance.now() - started;

  const phase = {};
  let time = 0, painted = null, work = null, fade = 0, fadeTime = FADE.drift, age = 0, frontTime = 0, backTime = 0;
  let stale = false, lightSteps = [], lightDirty = false, lightWait = 0, budgetPerFrame = 90000 * tier.budget;
  const timing = { volumeMs, firstMs: 0, panoramas: 0, lastFrames: 0, frames: 0 };

  // the tone curve pales bright colours; push them away from white by k
  const deepen = (target, c, k) => {
    const top = Math.max(c[0], c[1], c[2], 1e-6);
    return target.set(c[0] * Math.pow(c[0] / top, k), c[1] * Math.pow(c[1] / top, k), c[2] * Math.pow(c[2] / top, k));
  };

  function applyColours(p) {
    const u = uniforms, night = ramp(.35, .9, p.stars), warm = clamp01((p.warmth - .1) * 7);
    u.uSkySun.value.fromArray(p.sun).normalize();
    u.uSkyWarm.value = warm;
    u.uSkyOvercast.value = p.overcast || 0;
    u.uSkyNight.value = night;
    deepen(u.uSkyZenith.value, p.zenith, (.38 + .34 * (1 - warm)) * (1 - night));
    const noon = (1 - warm) * (1 - night);
    const h = deepen(u.uSkyHorizon.value, p.horizon, .7 * warm + .55 * noon).multiplyScalar(1 - .1 * warm - .06 * noon);
    // away from the sun the horizon cools: the warmer the phase, the more it turns to a pale mauve blue
    const l = p.horizon[0] * .2126 + p.horizon[1] * .7152 + p.horizon[2] * .0722;
    const away = u.uSkyAway.value.set(h.x + (l * .70 - h.x) * warm, h.y + (l * .74 - h.y) * warm, h.z + (l * 1.10 - h.z) * warm);
    // the band between: a luminous clear blue rather than the muddy average of orange and navy
    const z = u.uSkyZenith.value;
    u.uSkyMid.value.set(z.x * 2.0 + (away.x - z.x * 2.0) * .14, z.y * 2.15 + (away.y - z.y * 2.15) * .14, z.z * 1.75 + (away.z - z.z * 1.75) * .14);
    u.uSkyGlow.value.fromArray(p.glow).multiplyScalar(p.glowPower);
    deepen(u.uSkyLit.value, p.cloudLit, 1.05 * warm).multiplyScalar(1 + .06 * warm - .2 * night);
    // the tone curve turns a pure orange salmon; a little more green keeps it gold
    u.uSkyLit.value.y *= 1 + .16 * warm;
    u.uSkyLit.value.z *= 1 - .08 * warm;
    u.uSkyShade.value.fromArray(p.cloudShade);
    u.uSkyShade.value.x *= 1 - .42 * warm - .2 * night;
    u.uSkyShade.value.y *= 1 - .30 * warm - .2 * night;
    u.uSkyShade.value.z *= 1 + .12 * warm - .12 * night;
    // the silver line of the moon
    u.uSkyLining.value.fromArray(p.cloudLit).multiplyScalar(2.7 * night);
    deepen(u.uSkyRim.value, p.glow, .55 * warm).multiplyScalar(p.glowPower * .95 * (1 - .7 * night));
    u.uSkyRim.value.y *= 1 + .14 * warm;
    domeUniforms.uSkyMoon.value = night;
    domeUniforms.uSkyStars.value = p.stars;
    const sunPeak = 34 * (1 - night);
    domeUniforms.uSkyDisc.value.fromArray(p.sunColor).multiplyScalar(sunPeak + .78 * night);
    stars.visible = p.stars > .02;

    const e = envMaterial.uniforms, up = Math.max(0, u.uSkySun.value.y);
    // the sea below the horizon, and light bouncing off pale stone and gardens
    e.uSea.value.set(p.seaDeep[0] * .6 + p.seaShallow[0] * .25, p.seaDeep[1] * .6 + p.seaShallow[1] * .25, p.seaDeep[2] * .6 + p.seaShallow[2] * .25)
      .multiplyScalar(.6 + p.sunPower * .3);
    const sunOn = p.sunPower * (up * .8 + .12) / Math.PI;
    e.uLand.value.set(
      p.ground[0] * (p.sunColor[0] * sunOn + p.zenith[0] * .5 + p.horizon[0] * .25),
      p.ground[1] * (p.sunColor[1] * sunOn + p.zenith[1] * .5 + p.horizon[1] * .25),
      p.ground[2] * (p.sunColor[2] * sunOn + p.zenith[2] * .5 + p.horizon[2] * .25));
    // evening air reddens and swallows sooner than clear noon air
    painter.setAir(135 - 75 * warm, .5 + .35 * Math.max(warm, night));
  }

  function copyPhase(next) {
    for (const key in next) {
      const v = next[key];
      if (Array.isArray(v)) { phase[key] ||= [0, 0, 0]; for (let i = 0; i < 3; i++) phase[key][i] = v[i]; }
      else phase[key] = v;
    }
  }

  const outdated = () => painted && (Math.hypot(phase.sun[0] - painted.sun.x, phase.sun[1] - painted.sun.y, phase.sun[2] - painted.sun.z) > .02
    || Math.abs(phase.cloudCover - painted.cover) > .015);

  // ---- light: horizon, then the equirect, then its pre-filtering, one step per frame ----
  const stepHorizon = () => screen.draw(horizonMaterial, horizon);
  const stepEnvSource = () => screen.draw(envMaterial, envSource);
  const stepFilter = () => { envTarget = pmrem.fromEquirectangular(envSource.texture, envTarget); };
  const LIGHT = [stepHorizon, stepEnvSource, stepFilter];
  const refreshLight = () => { lightDirty = true; };
  // Returns true when this frame's GPU time went into the light.
  function lightStep(step) {
    lightWait -= step;
    if (!lightSteps.length && lightDirty && lightWait <= 0) { lightDirty = false; lightWait = .5; lightSteps = LIGHT.slice(); }
    const next = lightSteps.shift();
    if (next) offscreen(next);
    return !!next;
  }

  function shifts() {
    uniforms.uSkyShift.value.set(painter.drift * (time - frontTime) / (Math.PI * 2), painter.drift * (time - backTime) / (Math.PI * 2));
  }

  function swap() {
    [front, back] = [back, front];
    frontTime = backTime;
    uniforms.uSkyPanoA.value = front.texture;
    uniforms.uSkyPanoB.value = back.texture;
    uniforms.uSkyBlend.value = 0;
    fade = 0;
  }

  // Everything at once: at start and for still pictures.
  function renderNow() {
    const t0 = performance.now();
    offscreen(() => {
      const job = painter.plan(phase, time);
      painter.paint(job, front, Infinity);
      screen.clear(back);      // allocate the second panorama now, not in the first drifting frame
      painted = job;
      frontTime = backTime = time;
      uniforms.uSkyBlend.value = 0;
      uniforms.uSkyPanoA.value = front.texture;
      uniforms.uSkyPanoB.value = back.texture;
      shifts();
      for (const step of LIGHT) step();
    });
    work = null; fade = 0; age = 0; stale = false; lightSteps = []; lightDirty = false;
    timing.panoramas++;
    const ms = performance.now() - t0;
    if (!timing.firstMs) timing.firstMs = performance.now() - started;
    timing.lastNowMs = ms;
  }

  function setPhase(next, { instant = false } = {}) {
    const first = !painted;
    copyPhase(next);
    applyColours(phase);
    if (first || instant) { renderNow(); return; }
    if (outdated()) stale = true;
    refreshLight();
  }

  function update(dt, elapsed) {
    if (!painted) return;
    const step = Math.min(Math.max(dt || 0, 0), .1);
    if (!reduced) {
      time += step;
      domeUniforms.uSkyTime.value = elapsed ?? time;
      age += step;
    }
    stars.material.uniforms.uSkyPixel.value = renderer.getRenderTarget()?.height / 900 || renderer.domElement.height / 900 || 1;

    const lit = lightStep(step || 1 / 60);
    if (fade > 0) {
      uniforms.uSkyBlend.value = ramp(0, 1, 1 - fade / fadeTime);
      fade -= step || 1 / 60;
      if (fade <= 0) { swap(); refreshLight(); }
    } else if (work) {
      if (lit) { shifts(); return; }
      // a phase change is waited for, so it paints twice as fast as the idle drift
      const done = offscreen(() => painter.paint(work, back, budgetPerFrame * (work.urgent ? 1.6 : 1)));
      timing.frames++;
      if (done) {
        painted = work; backTime = work.time;
        fadeTime = work.urgent ? FADE.phase : FADE.drift;
        fade = fadeTime; work = null;
        timing.lastFrames = timing.frames; timing.panoramas++;
      }
    } else if (stale || (!reduced && age > CYCLE)) {
      work = painter.plan(phase, time + (stale ? 0 : FADE.drift * .5));
      work.urgent = stale;
      stale = false; age = 0; timing.frames = 0;
      if (outdated()) work.urgent = true;
    }
    shifts();
  }

  return {
    mesh, stars,
    get environment() { return envTarget?.texture || null; },
    panorama: {
      get textureA() { return front.texture; },
      get textureB() { return back.texture; },
      get blend() { return uniforms.uSkyBlend.value; },
      uniforms, GLSL: SKY_GLSL,
    },
    horizonTexture: horizon.texture,
    horizonUniforms: { uSkyHorizonMap: { value: horizon.texture } },
    horizonGLSL: HORIZON_GLSL,
    setPhase, update, renderNow,
    // for the lab and budget tuning: weighted panorama texels painted per frame
    setBudget(texels) { budgetPerFrame = texels; },
    stats() {
      return {
        ...timing, quality, width: tier.width, height: tier.height, clouds: painter.count, budgetPerFrame,
        pendingJobs: work ? work.jobs.length - work.next : 0, fading: fade > 0,
        textureBytes: tier.width * tier.height * 8 * 2 + volumes.bytes + tier.env * tier.env / 2 * 8 + 64 * 32 * 8,
        stars: STARS, dust: DUST,
      };
    },
    dispose() {
      front.dispose(); back.dispose(); envSource.dispose(); envTarget?.dispose(); horizon.dispose(); pmrem.dispose();
      volumes.dispose(); painter.dispose(); screen.dispose();
      envMaterial.dispose(); horizonMaterial.dispose(); domeMaterial.dispose(); triangle.dispose();
      stars.geometry.dispose(); stars.material.dispose();
    },
  };
}
