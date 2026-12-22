// The island's picture pipeline: multisampled HDR scene, a grab of it for water, ambient occlusion, height fog and
// aerial perspective, light shafts, bloom, filmic grade, edge clean-up. The scene must render with NoToneMapping.
// Pass the camera that actually draws (the view camera when plan space and world space differ).
import * as THREE from 'three';
import { PHASES } from './sysworld-phases.js';
import * as S from './sysworld-post-shaders.js';
import { compileMaterials } from './sysworld-compile.js';

const TIERS = {
  low: { samples: 2, ao: null, shafts: 'none', levels: 4, aa: false },
  medium: { samples: 4, ao: [2, 5], shafts: 'screen', levels: 5, aa: true },
  high: { samples: 4, ao: [3, 8], shafts: 'volume', steps: 28, scale: 2, levels: 6, aa: true },
  ultra: { samples: 4, ao: [5, 10], shafts: 'volume', steps: 40, scale: 2, levels: 7, aa: true },
};

// Void-and-cluster blue noise, 32 x 32, deterministic.
function blueNoise() {
  const n = 32, total = n * n, energy = new Float32Array(total), ranks = new Uint8Array(total * 4), taken = new Uint8Array(total);
  const kernel = new Float32Array(total);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = Math.min(x, n - x), dy = Math.min(y, n - y);
    kernel[y * n + x] = Math.exp(-(dx * dx + dy * dy) / 4.5);
  }
  let next = 5 * n + 11;
  for (let rank = 0; rank < total; rank++) {
    taken[next] = 1;
    ranks[next * 4] = Math.floor(rank * 256 / total);
    const px = next % n, py = next / n | 0;
    let best = Infinity, at = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      energy[i] += kernel[((y - py + n) % n) * n + (x - px + n) % n];
      if (!taken[i] && energy[i] < best) { best = energy[i]; at = i; }
    }
    next = at;
  }
  const texture = new THREE.DataTexture(ranks, n, n);
  texture.needsUpdate = true;
  return texture;
}

export function createPost({ renderer, quality = 'high' }) {
  const tier = TIERS[quality] || TIERS.high;
  const gl = renderer.getContext();
  const owned = [];
  const own = value => { owned.push(value); return value; };

  const triangle = own(new THREE.BufferGeometry());
  triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const screen = new THREE.Mesh(triangle);
  screen.frustumCulled = false;
  const screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const material = (fragmentShader, uniforms, defines = {}) => own(new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: S.VERTEX, fragmentShader, uniforms, defines,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  const target = (options = {}) => own(new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType, ...options }));
  const depthTexture = () => {
    const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    return depth;
  };
  const nearest = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };

  const hdr = target({ depthBuffer: true, samples: Math.min(tier.samples, renderer.capabilities.maxSamples), depthTexture: depthTexture() });
  const grabTarget = target({ depthBuffer: true, depthTexture: depthTexture() });
  const half = target({ type: THREE.FloatType, format: THREE.RedFormat, ...nearest });
  const quarter = target({ type: THREE.FloatType, format: THREE.RedFormat, ...nearest });
  const byte = { type: THREE.UnsignedByteType };
  const aoA = tier.ao ? target(byte) : null, aoB = tier.ao ? target(byte) : null;
  const shaftA = tier.shafts !== 'none' ? target() : null, shaftB = tier.shafts !== 'none' ? target() : null;
  const composite = target();
  const down = Array.from({ length: tier.levels }, () => target());
  const up = Array.from({ length: tier.levels - 1 }, () => target());
  const ldr = tier.aa ? target(byte) : null;
  const noise = own(blueNoise());

  const vec2 = () => ({ value: new THREE.Vector2() });
  const view = { uProj: { value: new THREE.Vector4() }, uDepth: { value: new THREE.Vector2() } };

  const depthPass = material(S.DEPTH_FRAGMENT, { ...view, uSource: { value: null }, uLinear: { value: 0 } });
  const aoPass = tier.ao && material(S.AO_FRAGMENT, { ...view, uHalf: { value: half.texture }, uQuarter: { value: quarter.texture }, uTexel: vec2() },
    { AO_SLICES: tier.ao[0], AO_STEPS: tier.ao[1] });
  const blurPass = material(S.BLUR_FRAGMENT, { uSource: { value: null }, uGuide: { value: null }, uStep: vec2(), uKeep: { value: 0 } });
  const shaftPass = tier.shafts === 'volume' ? material(S.SHAFT_FRAGMENT, {
    ...view, uHalf: { value: half.texture }, uShadow: { value: null }, uNoise: { value: noise },
    uShadowMatrix: { value: [] }, uWorld: { value: new THREE.Matrix4() }, uHazeHeight: { value: 40 }, uSigma: { value: .004 },
  }, { SHAFT_STEPS: tier.steps, CASCADES: 4 }) : null;
  const radialPass = tier.shafts !== 'none' ? material(S.RADIAL_FRAGMENT, { uHalf: { value: half.texture }, uNoise: { value: noise }, uSunUv: vec2(), uAspect: { value: 1.6 } }) : null;

  const compositeUniforms = {
    ...view, uColor: { value: hdr.texture }, uDepthFull: { value: hdr.depthTexture }, uAo: { value: aoA?.texture || null }, uAoDepth: { value: half.texture },
    uShaft: { value: shaftA?.texture || null }, uHorizon: { value: null }, uWorld: { value: new THREE.Matrix4() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunLight: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Vector3() },
    uSunHaze: { value: new THREE.Vector3() }, uWater: { value: new THREE.Vector3() }, uFog: { value: new THREE.Vector4() }, uMist: { value: new THREE.Vector4() },
    uAmount: { value: new THREE.Vector4() }, uExposure: { value: 1 }, uTime: { value: 0 }, uDebug: { value: 0 },
  };
  const defines = {};
  if (tier.ao) defines.USE_AO = '';
  if (tier.shafts !== 'none') defines.USE_SHAFTS = '';
  const compositePass = material(S.COMPOSITE_FRAGMENT, compositeUniforms, defines);

  const downFirst = material(S.DOWN_FRAGMENT, { uSource: { value: null }, uTexel: vec2() }, { KARIS: '' });
  const downPass = material(S.DOWN_FRAGMENT, { uSource: { value: null }, uTexel: vec2() });
  const upPass = material(S.UP_FRAGMENT, { uSource: { value: null }, uBase: { value: null }, uTexel: vec2() });
  const gradePass = material(S.GRADE_FRAGMENT, {
    uSource: { value: composite.texture }, uBloom: { value: (up[0] || down[0]).texture }, uGrade: { value: new THREE.Vector4(0, 1, 1, 1) },
    uLens: { value: new THREE.Vector4(.05, .16, 0, 1.6) }, uFade: { value: new THREE.Vector3() }, uFadeAmount: { value: 0 },
    uLetterbox: { value: 0 }, uDebug: { value: 0 }, uNight: { value: 0 },
  }, { BLOOM_SCALE: (6 / tier.levels).toFixed(4), ...(tier.aa ? {} : { DIRECT: '' }) });
  const finalPass = tier.aa ? material(S.FINAL_FRAGMENT, { uSource: { value: ldr.texture }, uTexel: vec2(), uFinal: { value: new THREE.Vector4() }, uTime: { value: 0 } }) : null;

  // ---- grab of the opaque scene for water ----
  const grabUniforms = { colorTexture: { value: grabTarget.texture }, depthTexture: { value: grabTarget.depthTexture }, resolution: { value: new THREE.Vector2(1, 1) } };
  const attached = new Map();
  let grabbing = false, grabbed = false, grabCount = 0;

  function resolveGrab(current) {
    if (!grabbing || grabbed || current.getRenderTarget() !== hdr) return;
    grabbed = true;
    grabCount++;
    const source = renderer.properties.get(hdr), destination = renderer.properties.get(grabTarget);
    const from = source.__webglMultisampledFramebuffer || source.__webglFramebuffer;
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    if (scissor) gl.disable(gl.SCISSOR_TEST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, destination.__webglFramebuffer);
    gl.blitFramebuffer(0, 0, hdr.width, hdr.height, 0, 0, hdr.width, hdr.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    renderer.state.bindFramebuffer(gl.FRAMEBUFFER, from);
    if (scissor) gl.enable(gl.SCISSOR_TEST);
  }

  const grab = {
    uniforms: grabUniforms,
    /** `mesh` must draw after the opaque world (transparent, or a higher renderOrder). */
    attach(mesh) {
      if (!attached.has(mesh)) {
        const previous = mesh.onBeforeRender;
        attached.set(mesh, previous);
        mesh.onBeforeRender = function (current, ...rest) { previous.call(this, current, ...rest); resolveGrab(current); };
      }
      return grabUniforms;
    },
  };

  const options = {
    exposure: 1, ao: true, aoStrength: 1, shafts: true, shaftStrength: 1, fog: true, fogStrength: 1, bloom: true, bloomStrength: 1,
    fxaa: true, sharpen: .32, grain: .008, vignette: .14, aberration: 0, streak: 0, letterbox: 0,
    fade: 0, fadeColor: new THREE.Color(0, 0, 0), underwater: 0, debug: 0,
  };

  const phase = {};
  let sun = null, horizon = null, width = 1, height = 1, time = 0, shaftsDrawn = 0;
  const forward = new THREE.Vector3(), sunPoint = new THREE.Vector3(), eye = new THREE.Vector3();

  function setPhase(next) {
    const p = typeof next === 'string' ? PHASES[next] : next;
    for (const key in p) {
      if (Array.isArray(p[key])) { phase[key] ||= [0, 0, 0]; for (let i = 0; i < 3; i++) phase[key][i] = p[key][i]; }
      else phase[key] = p[key];
    }
  }
  setPhase('day');

  function setSize(w, h, dpr = 1) {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    width = Math.max(1, Math.floor(w * dpr));
    height = Math.max(1, Math.floor(h * dpr));
    hdr.setSize(width, height);
    grabTarget.setSize(width, height);
    grabUniforms.resolution.value.set(width, height);
    const hw = Math.ceil(width / 2), hh = Math.ceil(height / 2), qw = Math.ceil(hw / 2), qh = Math.ceil(hh / 2);
    half.setSize(hw, hh);
    quarter.setSize(qw, qh);
    aoA?.setSize(hw, hh); aoB?.setSize(hw, hh);
    const sw = tier.scale === 2 ? hw : qw, sh = tier.scale === 2 ? hh : qh;
    shaftA?.setSize(sw, sh); shaftB?.setSize(sw, sh);
    composite.setSize(width, height);
    let bw = width, bh = height;
    for (let i = 0; i < down.length; i++) {
      bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
      down[i].setSize(bw, bh);
      up[i]?.setSize(bw, bh);
    }
    ldr?.setSize(width, height);
  }

  function draw(pass, to) {
    screen.material = pass;
    renderer.setRenderTarget(to);
    renderer.render(screen, screenCamera);
  }

  function blur(a, b, keep = 0) {
    const u = blurPass.uniforms;
    u.uKeep.value = keep;
    u.uGuide.value = half.texture;
    u.uSource.value = a.texture; u.uStep.value.set(1 / a.width, 0);
    draw(blurPass, b);
    u.uSource.value = b.texture; u.uStep.value.set(0, 1 / a.height);
    draw(blurPass, a);
  }

  function updateUniforms(camera) {
    const p = camera.projectionMatrix.elements;
    view.uProj.value.set(p[0], p[5], p[8], p[9]);
    view.uDepth.value.set(p[10], p[14]);
    const u = compositeUniforms;
    u.uWorld.value.copy(camera.matrixWorld);
    u.uSunDir.value.fromArray(phase.sun).normalize();
    u.uSunLight.value.fromArray(phase.sunColor).multiplyScalar(phase.sunPower);
    u.uHaze.value.fromArray(phase.haze);
    u.uSunHaze.value.fromArray(phase.sunHaze);
    u.uWater.value.fromArray(phase.seaShallow).multiplyScalar(.55);
    u.uHorizon.value = horizon;
    u.uFog.value.set(phase.hazeDensity, phase.hazeHeight, options.fog ? options.fogStrength : 0, horizon ? 1 : 0);
    u.uMist.value.set(options.fog ? phase.mist || 0 : 0, phase.mistTop || 14, phase.mistStart ?? 25, time);
    u.uExposure.value = phase.exposure * options.exposure;
    u.uTime.value = time;
    u.uDebug.value = options.debug;
    const g = gradePass.uniforms;
    g.uGrade.value.set(phase.warmth, phase.contrast, phase.saturation, phase.exposure * options.exposure);
    g.uLens.value.set(options.bloom ? Math.min(.5, .045 * options.bloomStrength) : 0, options.vignette, options.streak, width / height);
    g.uFade.value.set(options.fadeColor.r, options.fadeColor.g, options.fadeColor.b);
    g.uFadeAmount.value = options.fade;
    g.uLetterbox.value = options.letterbox;
    g.uDebug.value = options.debug;
    g.uNight.value = Math.min(1, Math.max(0, (phase.stars - .2) * 1.4));
  }

  // Volumetric march through the cascades, or the screen-space smear; returns the composite's (strength, mode).
  function drawShafts(camera) {
    const amount = compositeUniforms.uAmount.value;
    amount.y = 0; amount.z = 0;
    if (!shaftA || !options.shafts || options.underwater >= 1) return;
    const night = phase.stars > .5 ? 1 : 0;
    camera.getWorldDirection(forward);
    const volume = sun?.volume;
    if (tier.shafts === 'volume' && volume?.map) {
      const u = shaftPass.uniforms;
      if (shaftPass.defines.CASCADES !== volume.count) { shaftPass.defines.CASCADES = volume.count; shaftPass.needsUpdate = true; }
      u.uShadow.value = volume.map;
      u.uShadowMatrix.value = volume.matrices;
      u.uWorld.value.copy(camera.matrixWorld);
      u.uHazeHeight.value = phase.hazeHeight * .55;
      draw(shaftPass, shaftA);
      amount.y = (night ? .0008 : .0003 + phase.warmth * .009) * options.shaftStrength;
    } else {
      // screen space: only while the light is in front of the camera
      const facing = forward.dot(compositeUniforms.uSunDir.value);
      if (facing < .15) return;
      eye.setFromMatrixPosition(camera.matrixWorld);
      sunPoint.copy(compositeUniforms.uSunDir.value).multiplyScalar(1000).add(eye).project(camera);
      radialPass.uniforms.uSunUv.value.set(sunPoint.x * .5 + .5, sunPoint.y * .5 + .5);
      radialPass.uniforms.uAspect.value = width / height;
      draw(radialPass, shaftA);
      amount.y = (night ? .008 : .01 + phase.warmth * .05) * options.shaftStrength * Math.min(1, (facing - .15) * 3);
      amount.z = 1;
    }
    blur(shaftA, shaftB, 1);
    shaftsDrawn++;
  }

  // Everything after the scene render.
  function process(camera) {
    updateUniforms(camera);
    const needsDepth = tier.ao || shaftA;
    if (needsDepth) {
      depthPass.uniforms.uSource.value = hdr.depthTexture; depthPass.uniforms.uLinear.value = 0;
      draw(depthPass, half);
      if (tier.ao) {
        depthPass.uniforms.uSource.value = half.texture; depthPass.uniforms.uLinear.value = 1;
        draw(depthPass, quarter);
      }
    }
    const amount = compositeUniforms.uAmount.value;
    amount.x = tier.ao && options.ao ? options.aoStrength : 0;
    amount.w = options.underwater;
    if (amount.x > 0) {
      aoPass.uniforms.uTexel.value.set(1 / half.width, 1 / half.height);
      draw(aoPass, aoA);
      blur(aoA, aoB);
    }
    drawShafts(camera);
    draw(compositePass, composite);

    if (options.bloom) {
      let source = composite;
      for (let i = 0; i < down.length; i++) {
        const pass = i ? downPass : downFirst;
        pass.uniforms.uSource.value = source.texture;
        pass.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
        draw(pass, down[i]);
        source = down[i];
      }
      for (let i = up.length - 1; i >= 0; i--) {
        upPass.uniforms.uSource.value = source.texture;
        upPass.uniforms.uBase.value = down[i].texture;
        upPass.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
        draw(upPass, up[i]);
        source = up[i];
      }
      // the chain sums its levels; keep the mean
      gradePass.uniforms.uBloom.value = source.texture;
    }
    draw(gradePass, ldr);
    if (finalPass) {
      const u = finalPass.uniforms;
      u.uTexel.value.set(1 / width, 1 / height);
      u.uFinal.value.set(options.sharpen, options.grain, options.aberration, options.fxaa ? 1 : 0);
      u.uTime.value = time;
      draw(finalPass, null);
    }
  }

  function render(scene, camera, dt = 0) {
    time = (time + Math.min(.1, Math.max(0, dt))) % 1000;
    const autoClear = renderer.autoClear, toneMapping = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    if (attached.size) renderer.initRenderTarget(grabTarget);
    renderer.autoClear = true;
    grabbed = false;
    grabbing = true;
    renderer.setRenderTarget(hdr);
    renderer.render(scene, camera);
    grabbing = false;
    renderer.autoClear = false;
    process(camera);
    renderer.autoClear = autoClear;
    renderer.toneMapping = toneMapping;
    renderer.setRenderTarget(null);
  }

  const bytes = t => {
    if (!t) return 0;
    const pixel = t.texture.type === THREE.UnsignedByteType ? 4 : t.texture.format === THREE.RedFormat ? 4 : 8;
    const depth = t.depthTexture ? 4 : 0;
    return t.width * t.height * (pixel + depth + (t.samples > 1 ? t.samples * (pixel + 4) : 0));
  };
  const all = () => [hdr, grabTarget, half, quarter, aoA, aoB, shaftA, shaftB, composite, ...down, ...up, ldr].filter(Boolean);

  const size = renderer.getSize(new THREE.Vector2());
  setSize(size.x, size.y, renderer.getPixelRatio());

  // Every pass of the chain, compiled before the first frame needs it.
  const compile = () => {
    const last = finalPass || gradePass;
    return compileMaterials(renderer, owned.filter(o => o.isShaderMaterial && o !== last), { screen: [last], geometry: triangle });
  };

  return {
    compile,
    render, setSize, setPhase, grab, options,
    setSky({ horizonTexture } = {}) { horizon = horizonTexture || null; },
    setSun(light) { sun = light; light?.attach?.(renderer); },
    /** The passes after the scene render, on the last frame's scene (for timing). */
    replay(camera) {
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      process(camera);
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(null);
    },
    stats: () => ({
      quality, width, height, samples: hdr.samples, targets: all().length,
      targetBytes: all().reduce((sum, t) => sum + bytes(t), 0), hdrBytes: bytes(hdr) + bytes(grabTarget),
      grabs: grabCount, shaftFrames: shaftsDrawn, shafts: tier.shafts, ao: tier.ao ? `${tier.ao[0]}x${tier.ao[1]}` : 'off', bloomLevels: tier.levels,
    }),
    dispose() {
      for (const [mesh, previous] of attached) mesh.onBeforeRender = previous;
      attached.clear();
      for (const t of all()) t.depthTexture?.dispose();
      for (const item of owned) item.dispose();
      owned.length = 0;
    },
  };
}
