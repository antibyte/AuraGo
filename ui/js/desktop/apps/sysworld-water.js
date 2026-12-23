// The running fresh water of the island: falls, streams, canals, fountains, spray. World space, metres, seconds.
// The scene must be drawn after the opaque world: canals and pools read the grab of that world (post.grab).
import * as THREE from 'three';
import { PHASES } from './sysworld-phases.js';
import { LAND_GLSL } from './sysworld-land.js';
import { createWaterTextures } from './sysworld-water-textures.js';
import { createBuilder, geometryBytes, sunVisibility } from './sysworld-water-geometry.js';
import { COMMON, SURFACE_VERTEX, SURFACE_FRAGMENT, SHEET_VERTEX, SHEET_FRAGMENT } from './sysworld-water-shaders.js';
import { buildFalls } from './sysworld-water-falls.js';
import { buildCanals, createPetals } from './sysworld-water-canals.js';
import { createParticles, createSpray } from './sysworld-water-spray.js';
import { buildFountains, bakeModel } from './sysworld-water-models.js';

const TIERS = {
  low: { ssr: 0, grab: false, spray: .22 },
  medium: { ssr: 0, grab: true, spray: .55 },
  high: { ssr: 12, grab: true, spray: 1 },
  ultra: { ssr: 20, grab: true, spray: 1 },
};
const FROZEN = 12;
const SUNS = ['day', 'evening', 'night'].map(k => { const s = PHASES[k].sun, n = Math.hypot(...s); return [s[0] / n, s[1] / n, s[2] / n]; });
const FALLBACK_SKY = 'vec3 skyRadiance(vec3 d){return mix(vec3(0.42,0.62,0.86),vec3(0.045,0.15,0.42),pow(clamp(d.y,0.0,1.0),0.5));}';

const WET_VERTEX = /* glsl */`
attribute float aWet;
attribute vec3 aSun;
uniform vec3 wSunMix;
varying vec3 vWorld; varying vec3 vN; varying float vWet; varying float vLit; varying vec3 vSky;
void main(){
  vWorld = position; vN = normal; vWet = aWet; vLit = dot(aSun, wSunMix);
  vec3 mirror = reflect(normalize(position - cameraPosition), normal);
  mirror.y = abs(mirror.y);
  vSky = min(skyRadiance(normalize(mirror)), vec3(5.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
// A film of water on the rock: darkens what is there and adds a broken gloss on top (premultiplied).
const WET_FRAGMENT = /* glsl */`
varying vec3 vWorld; varying vec3 vN; varying float vWet; varying float vLit; varying vec3 vSky;
void main(){
  vec2 p = vec2(vWorld.x + vWorld.z, vWorld.y);
  float streak = texture(wNoise, vec2(p.x * 0.23, p.y * 0.035)).r, fine = texture(wNoise, vec2(p.x * 0.71, p.y * 0.12 + wTime * 0.09)).g;
  float wet = clamp(vWet * 1.5 - 0.55 + (streak - 0.5) * 1.6, 0.0, 1.0);
  if (wet < 0.004) discard;
  vec3 ray = normalize(vWorld - cameraPosition);
  vec3 n = normalize(vN + vec3(fine - 0.5, 0.0, streak - 0.5) * 0.7);
  float fresnel = 0.02 + 0.98 * pow(1.0 - clamp(-dot(ray, n), 0.0, 1.0), 5.0);
  // glossy only where the spray keeps it wet; far off the gloss widens and calms instead of sparkling
  float splash = smoothstep(0.55, 0.95, vWet), far = 1.0 / (1.0 + max(distance(vWorld, cameraPosition) - 20.0, 0.0) * 0.05);
  n = normalize(mix(normalize(vN), n, 0.25 + 0.75 * far));
  float glint = pow(max(dot(reflect(ray, n), wSun), 0.0), mix(6.0, 40.0, splash * far)) * smoothstep(0.45, 0.8, fine) * splash * far;
  vec3 gloss = vSky * fresnel * (0.08 + 0.2 * splash * far) + wSunLight * glint * vLit * vLit * 0.04;
  float run = smoothstep(0.72, 0.9, fine) * smoothstep(0.55, 0.9, vWet);
  gloss += vec3(0.5) * swLit(ray, vLit, vec3(0.3) * vSky) * run * 0.3;
  gl_FragColor = vec4(gloss, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * wet, wet * 0.85);
}`;

const SURFACE_LAYOUT = { position: 3, aFlow: 2, aData: 4, aCoord: 2, aKind: 1 };
const SHEET_LAYOUT = { position: 3, aOut: 3, aSheet: 4, aKind: 2 };
const PREMULTIPLIED = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export function createWater({ renderer, quality = 'high', reduced = false, terrain, sky, grabUniforms = null, fountains = [] }) {
  const started = performance.now();
  const tier = TIERS[quality] || TIERS.high;
  const grab = tier.grab && grabUniforms?.colorTexture?.value !== undefined;
  const textures = createWaterTextures();
  const skyGlsl = (sky?.glsl || FALLBACK_SKY) + '\n';

  const uniforms = {
    ...(sky?.uniforms || {}),
    wNoise: { value: textures.noise }, wWave: { value: textures.wave },
    wTime: { value: FROZEN }, wFlowT: { value: FROZEN }, wDrift: { value: FROZEN }, wFlow: { value: .6 }, wNight: { value: 0 },
    wSun: { value: new THREE.Vector3(0, 1, 0) }, wSunLight: { value: new THREE.Vector3() }, wHorizon: { value: new THREE.Vector3() },
    wSunMix: { value: new THREE.Vector3(1, 0, 0) }, wWind: { value: new THREE.Vector2(.6, .25) }, wPixel: { value: .001 },
    wViewProj: { value: new THREE.Matrix4() }, wInvViewProj: { value: new THREE.Matrix4() }, wProj: { value: new THREE.Vector2(-1, -1) },
    swWColor: grab ? grabUniforms.colorTexture : { value: null },
    swWDepth: grab ? grabUniforms.depthTexture : { value: null },
    swWResolution: grab ? grabUniforms.resolution : { value: new THREE.Vector2(1, 1) },
    wRing: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, wRings: { value: 0 },
  };

  const world = material => { material.userData.world = true; return material; };
  const materials = {
    surface: world(new THREE.ShaderMaterial({
      name: 'sysworld-water-surface', uniforms, defines: { SW_WORLD: '', SW_SSR: grab ? tier.ssr : 0, SW_GRAB: grab ? 1 : 0 },
      vertexShader: skyGlsl + 'uniform vec3 wSunMix;\nattribute vec3 aSun;\n' + SURFACE_VERTEX.replace('vData = aData;', 'vData = vec4(aData.xyz, dot(aSun, wSunMix));'),
      fragmentShader: COMMON + skyGlsl + SURFACE_FRAGMENT, side: THREE.DoubleSide,
    })),
    sheet: world(new THREE.ShaderMaterial({
      name: 'sysworld-water-sheets', uniforms, defines: { SW_WORLD: '' }, side: THREE.DoubleSide, ...PREMULTIPLIED,
      vertexShader: skyGlsl + 'uniform vec3 wSunMix;\nattribute vec3 aSun;\n' + SHEET_VERTEX.replace('vKind = aKind;', 'vKind = vec2(aKind.x, dot(aSun, wSunMix));'),
      fragmentShader: COMMON + SHEET_FRAGMENT,
    })),
    wet: world(new THREE.ShaderMaterial({
      name: 'sysworld-water-wet', uniforms, defines: { SW_WORLD: '' }, ...PREMULTIPLIED,
      vertexShader: skyGlsl + WET_VERTEX, fragmentShader: COMMON + WET_FRAGMENT,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    })),
  };

  // ---- build ----
  const builders = { surface: createBuilder(SURFACE_LAYOUT), sheets: createBuilder(SHEET_LAYOUT), drops: createParticles(), mist: createParticles() };
  const falls = buildFalls({ terrain, quality, ...builders });
  buildCanals(builders);
  const rings = buildFountains(fountains, { ...builders, discs: true });

  const heightAt = (x, z) => terrain.heightAt(x, z);
  const seen = new Map();
  // sun visibility for the three suns, shared by points that lie close together
  function sunsAt(position, stride, offset, count) {
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const x = position[i * stride + offset], y = position[i * stride + offset + 1], z = position[i * stride + offset + 2];
      const key = Math.round(x / 1.5) + ':' + Math.round(y / 1.5) + ':' + Math.round(z / 1.5);
      let lit = seen.get(key);
      if (!lit) seen.set(key, lit = SUNS.map(sun => sunVisibility(heightAt, x, y + .8, z, sun)));
      out.set(lit, i * 3);
    }
    return out;
  }
  const withSuns = geometry => {
    const p = geometry.attributes.position;
    geometry.setAttribute('aSun', new THREE.BufferAttribute(sunsAt(p.array, 3, 0, p.count), 3));
    return geometry;
  };

  const group = new THREE.Group();
  group.name = 'sysworld-water';
  group.userData.world = true;
  const addMesh = (geometry, material, name, order) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    mesh.userData.world = true;
    group.add(mesh);
    return mesh;
  };
  const surface = addMesh(withSuns(builders.surface.geometry()), materials.surface, 'sysworld-water-surface', 11);
  surface.frustumCulled = false;
  const sheets = addMesh(withSuns(builders.sheets.geometry()), materials.sheet, 'sysworld-water-sheets', 20);
  sheets.frustumCulled = false;
  addMesh(withSuns(falls.wet), materials.wet, 'sysworld-water-wet', 9);
  group.add(falls.boulders);

  const sprayInputs = { uniforms, common: COMMON, skyGlsl, grab };
  const spray = createSpray({ name: 'sysworld-water-spray', builder: builders.drops, mist: false, order: 22, ...sprayInputs });
  const mist = createSpray({ name: 'sysworld-water-mist', builder: builders.mist, mist: true, order: 23, ...sprayInputs });
  function fillSpray(s, builder, share) {
    s.fill(share);
    const origin = s.mesh.geometry.attributes.iOrigin;
    s.mesh.geometry.setAttribute('iSun', new THREE.InstancedBufferAttribute(sunsAt(origin.array, 3, 0, origin.count), 3));
  }
  for (const s of [spray, mist]) {
    s.mesh.material.vertexShader = 'uniform vec3 wSunMix;\nattribute vec3 iSun;\n' + s.mesh.material.vertexShader.replace('vEnv = iEnv;', 'vEnv = vec2(iEnv.x, dot(iSun, wSunMix));');
    group.add(s.mesh);
  }
  fillSpray(spray, builders.drops, tier.spray);
  fillSpray(mist, builders.mist, tier.spray);

  const petals = createPetals({ quality, uniforms, skyGlsl, landGlsl: LAND_GLSL });
  group.add(petals.mesh);

  const setRings = () => {
    const n = Math.min(8, rings.length);
    for (let i = 0; i < n; i++) uniforms.wRing.value[i].fromArray(rings[i]);
    uniforms.wRings.value = n;
  };
  setRings();

  // ---- state ----
  let flow = .6, flowTarget = .6, time = FROZEN, flowTime = FROZEN, drift = FROZEN;
  const wind = new THREE.Vector2(.6, .25);
  const size = new THREE.Vector2();

  function setPhase(phase) {
    const p = typeof phase === 'string' ? PHASES[phase] : phase;
    const sun = uniforms.wSun.value.fromArray(p.sun).normalize();
    uniforms.wSunLight.value.fromArray(p.sunColor).multiplyScalar(p.sunPower);
    uniforms.wHorizon.value.fromArray(p.horizon);
    uniforms.wNight.value = Math.min(1, Math.max(0, (p.stars - .2) * 1.4));
    const w = uniforms.wSunMix.value;
    w.set(
      1 / (1e-4 + (sun.x - SUNS[0][0]) ** 2 + (sun.y - SUNS[0][1]) ** 2 + (sun.z - SUNS[0][2]) ** 2) ** 2,
      1 / (1e-4 + (sun.x - SUNS[1][0]) ** 2 + (sun.y - SUNS[1][1]) ** 2 + (sun.z - SUNS[1][2]) ** 2) ** 2,
      1 / (1e-4 + (sun.x - SUNS[2][0]) ** 2 + (sun.y - SUNS[2][1]) ** 2 + (sun.z - SUNS[2][2]) ** 2) ** 2,
    );
    w.multiplyScalar(1 / (w.x + w.y + w.z));
  }
  setPhase('day');

  // Plain textures (no shared uniform objects) can be handed in again, for example after a resize.
  function setGrab(source) {
    if (!source || !grab) return;
    const value = v => v && typeof v === 'object' && 'value' in v ? v.value : v;
    if (source.colorTexture !== undefined) uniforms.swWColor.value = value(source.colorTexture);
    if (source.depthTexture !== undefined) uniforms.swWDepth.value = value(source.depthTexture);
    if (source.resolution !== undefined) uniforms.swWResolution.value.copy(value(source.resolution));
  }

  function update(dt, elapsed, camera) {
    const step = Math.min(.1, Math.max(0, dt || 0));
    flow += (flowTarget - flow) * Math.min(1, step * .8);
    uniforms.wFlow.value = flow;
    // the clocks are integrated, so a change of flow bends the speed and never jumps
    time = (time + step * (reduced ? .4 : 1)) % 3600;
    flowTime = (flowTime + step * (reduced ? .3 : 1) * (.45 + .92 * flow)) % 3600;
    if (!reduced) drift = (drift + step) % 3600;
    uniforms.wTime.value = time;
    uniforms.wFlowT.value = flowTime;
    uniforms.wDrift.value = drift;
    uniforms.wWind.value.lerp(wind, Math.min(1, step * .3));
    camera.updateMatrixWorld();
    uniforms.wViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    uniforms.wInvViewProj.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    uniforms.wProj.value.set(camera.projectionMatrix.elements[10], camera.projectionMatrix.elements[14]);
    renderer.getDrawingBufferSize(size);
    uniforms.wPixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, size.y));
  }

  function attachModel(root, spots = root.userData.spots) {
    const found = bakeModel(root, spots, builders);
    if (found.surfaces) { surface.geometry.dispose(); surface.geometry = withSuns(builders.surface.geometry()); }
    if (found.falls) {
      sheets.geometry.dispose();
      sheets.geometry = withSuns(builders.sheets.geometry());
      fillSpray(spray, builders.drops, tier.spray);
    }
    return found;
  }

  const buildMs = performance.now() - started;

  return {
    group, setPhase, setGrab, update, attachModel,
    /** Attach to post.grab so the canals get the picture of the opaque world. */
    grabMesh: surface,
    setWind(x, z) { wind.set(x, z); },
    setFlow(value) { flowTarget = Math.min(1, Math.max(0, value)); },
    stats() {
      const meshes = group.children;
      let buffers = 0, triangles = 0;
      for (const mesh of meshes) {
        buffers += geometryBytes(mesh.geometry) + (mesh.instanceMatrix?.array.byteLength || 0);
        const n = (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
        triangles += n * (mesh.isInstancedMesh ? mesh.count : mesh.geometry.isInstancedBufferGeometry ? mesh.geometry.instanceCount : 1);
      }
      return {
        quality, grab, drawCalls: meshes.length, triangles: Math.round(triangles), drops: spray.count, mistPuffs: mist.count,
        petals: petals.count, bufferBytes: buffers, textureBytes: textures.bytes, buildMs: Math.round(buildMs), exactRock: falls.exact,
        flow: +flow.toFixed(3),
      };
    },
    dispose() {
      for (const mesh of group.children) {
        if (mesh === spray.mesh || mesh === mist.mesh) continue;
        mesh.geometry.dispose();
      }
      falls.boulders.material.dispose();
      falls.boulders.dispose();
      petals.mesh.material.dispose();
      spray.dispose();
      mist.dispose();
      for (const material of Object.values(materials)) material.dispose();
      textures.dispose();
      seen.clear();
      group.clear();
      group.removeFromParent();
    },
  };
}
