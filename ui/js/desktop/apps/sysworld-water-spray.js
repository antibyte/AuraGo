// Spray and mist. Every particle is a camera-facing quad whose whole life is a function of the clock, so nothing is
// updated per frame. Droplets and foam heaps share one draw call, the mist banks (with the rainbow) a second one.
import * as THREE from 'three';
import { createBuilder, geometryBytes } from './sysworld-water-geometry.js';

export const PARTICLE_LAYOUT = Object.freeze({ iOrigin: 3, iVel: 3, iParam: 4, iEnv: 2 });
export const createParticles = () => createBuilder(PARTICLE_LAYOUT);

const VERTEX = /* glsl */`
attribute vec3 iOrigin, iVel;
attribute vec4 iParam;       // life (s), phase, size (m), type: 0 clot, 1 drop, 2 foam heap, 3 jet; mist: density
attribute vec2 iEnv;         // water level under it, sun visibility
uniform float wTime, wDrift, wFlow, wPixel;
uniform vec2 wWind;
varying vec2 vQ; varying vec3 vWorld; varying vec4 vInfo; varying vec3 vSkyUp; varying float vViewZ; varying vec2 vEnv;
void main(){
  float life = iParam.x, seed = iParam.y, size = iParam.z, type = iParam.w;
#if SW_MIST
  float age = fract(wDrift / life + seed) * life, t = age / life;
  float generation = floor(wDrift / life + seed);
  vec3 p = iOrigin + iVel * age + vec3(wWind.x, 0.0, wWind.y) * (0.5 * age * t * 1.3);
  p.x += sin(generation * 12.9 + seed * 30.0) * 0.8;
  p.y += sin(age * 0.9 + seed * 20.0) * 0.25 * t;
  float grow = size * (0.55 + 1.15 * t);
  float fade = smoothstep(0.0, 0.18, t) * (1.0 - smoothstep(0.45, 1.0, t)) * type;
  vec4 view = viewMatrix * vec4(p, 1.0);
  float spin = seed * 6.28 + age * 0.08 * (seed > 0.5 ? 1.0 : -1.0);
  vec2 q = position.xy;
  view.xy += mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q * grow;
  vWorld = p + (vec4(mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q * grow, 0.0, 0.0) * viewMatrix).xyz;
  vInfo = vec4(seed, t, grow, fade);
#else
  float age = fract(wTime / life + seed) * life, t = age / life;
  vec3 gravity = vec3(0.0, type > 1.5 && type < 2.5 ? -3.0 : -9.81, 0.0);
  vec3 p = iOrigin + iVel * age + gravity * (0.5 * age * age);
  vec3 velocity = iVel + gravity * age;
  float fade = 1.0, grow = size, stretch = 0.0;
  if (type < 0.5) {            // clot: tears apart and lengthens as it falls
    grow = size * (0.7 + 0.9 * t);
    stretch = min(length(velocity) * 0.06, 1.1);
    fade = smoothstep(0.02, 0.25, t) * (1.0 - smoothstep(0.88, 1.0, t)) * 0.7;
  } else if (type < 1.5) {     // thrown drop
    stretch = min(length(velocity) * 0.014, 0.16);
    fade = 0.55 * (1.0 - smoothstep(0.6, 1.0, t));
  } else if (type < 2.5) {     // foam heap
    grow = size * (0.45 + 0.9 * sin(t * 2.2));
    fade = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.4, 1.0, t)) * 0.8;
  } else {                     // fountain jet: a chain of glassy beads
    // a clear strand that thins on its way and breaks into droplets as it falls
    grow = size * (1.15 - 0.65 * t);
    stretch = min(length(velocity) * 0.05, 0.2) * (1.0 - 0.7 * t);
    p += vec3(sin(seed * 311.0), sin(seed * 547.0), cos(seed * 173.0)) * (0.09 * t * t * t);
    fade = 0.7 * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.93, 1.0, t));
  }
  fade *= step(fract(seed * 91.7), 0.35 + 0.65 * wFlow);
  vec4 view = viewMatrix * vec4(p, 1.0);
  // never thinner than a pixel and a half: fainter instead, so far spray does not sparkle
  float least = -view.z * wPixel * 1.4;
  if (grow < least) { fade *= grow / least * (0.5 + 0.5 * grow / least); grow = least; }
  vec3 along = (viewMatrix * vec4(velocity, 0.0)).xyz;
  vec2 axis = length(along.xy) > 0.01 ? normalize(along.xy) : vec2(0.0, -1.0);
  vec2 q = position.xy;
  float long_ = grow + stretch * min(1.0, length(along.xy) / max(length(along), 0.001));
  // (x, y) must stay a right-handed pair, or the quad faces away and is culled
  view.xy += axis * q.y * long_ + vec2(axis.y, -axis.x) * q.x * grow;
  vWorld = p;
  vInfo = vec4(seed, t, type, fade);
#endif
  vQ = position.xy; vEnv = iEnv;
  vViewZ = -view.z;
  vSkyUp = skyRadiance(vec3(0.0, 1.0, 0.0));
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = /* glsl */`
uniform sampler2D swWDepth;
uniform vec2 swWResolution, wProj;
uniform float wDrift;
varying vec2 vQ; varying vec3 vWorld; varying vec4 vInfo; varying vec3 vSkyUp; varying float vViewZ; varying vec2 vEnv;
float swSoft(float range){
#if SW_GRAB
  float depth = texture(swWDepth, gl_FragCoord.xy / swWResolution).r;
  float scene = wProj.y / (depth * 2.0 - 1.0 + wProj.x);
  return clamp((scene - vViewZ) / range, 0.0, 1.0);
#else
  return 1.0;
#endif
}
void main(){
  float r2 = dot(vQ, vQ);
  if (r2 > 1.0) discard;
  vec3 ray = normalize(vWorld - cameraPosition);
  vec3 color; float alpha;
#if SW_MIST
  float puff = texture(wNoise, vQ * 0.33 + vInfo.x * 7.0 + vec2(0.0, wDrift * 0.015)).r;
  float wisp = texture(wNoise, vQ * 0.8 - vInfo.x * 3.0 - vec2(wDrift * 0.02, 0.0)).a;
  float body = 1.0 - r2;
  body = body * body * smoothstep(0.05, 0.85, puff * 0.75 + wisp * 0.45 + 0.1);
  // fade out near the camera and over the water below, soft against rock
  alpha = body * vInfo.w * 0.17 * smoothstep(1.0, 7.0, vViewZ) * smoothstep(vEnv.x - 0.15, vEnv.x + vInfo.z * 0.5, vWorld.y) * swSoft(vInfo.z * 0.6);
  float toward = max(dot(ray, wSun), 0.0);
  color = vSkyUp * 0.7 + wHorizon * 0.16 + wSunLight * (0.045 + 0.42 * pow(toward, 6.0) + 0.06 * toward) * (0.45 + 0.55 * vEnv.y)
    + vec3(0.012, 0.022, 0.045) * wNight;
  color *= 0.85 + 0.25 * wisp;
  // rainbow: 42 degrees round the antisolar point, red outside; a fainter reversed bow at 51
  float angle = degrees(acos(clamp(dot(ray, -wSun), -1.0, 1.0)));
  float bow = (angle - 40.4) / 2.2, outer = (53.5 - angle) / 3.0;
  float on = (1.0 - wNight) * vEnv.y * smoothstep(0.0, 0.08, wSun.y) * alpha;
  vec3 spectrum = vec3(0.0);
  if (bow > -0.15 && bow < 1.15) spectrum += clamp(vec3(1.0 - abs(bow - 0.82) * 2.6, 1.0 - abs(bow - 0.52) * 2.6, 1.0 - abs(bow - 0.2) * 2.6), 0.0, 1.0);
  if (outer > 0.0 && outer < 1.0) spectrum += 0.3 * clamp(vec3(1.0 - abs(outer - 0.8) * 2.6, 1.0 - abs(outer - 0.5) * 2.6, 1.0 - abs(outer - 0.2) * 2.6), 0.0, 1.0);
  vec3 rainbow = spectrum * wSunLight * on * 0.11;
#else
  float type = vInfo.z;
  float torn = texture(wNoise, vQ * vec2(0.4, 0.22) + vInfo.x * 11.0).g;
  float body = 1.0 - smoothstep(0.15, 1.0, r2);
  // clots and heaps are swarms of drops: a soft heart that frays into threads, never a disc with an outline
  if (type < 0.5 || (type > 1.5 && type < 2.5)) {
    float fray = texture(wNoise, vQ * vec2(1.1, 0.46) - vInfo.x * 5.0).g;
    body = (1.0 - r2) * exp(-2.1 * r2) * smoothstep(0.34, 0.95, torn * 0.62 + fray * 0.5 + (0.5 - r2) * 0.2);
  }
  alpha = body * vInfo.w * swSoft(type > 2.5 ? 0.06 : 0.35);
  if (type > 1.5 && type < 2.5) alpha *= smoothstep(vEnv.x - 0.08, vEnv.x + 0.12, vWorld.y);
  color = vec3(0.85, 0.9, 0.93) * swLit(ray, vEnv.y, vSkyUp) * (0.85 + 0.35 * torn);
  // heaps are lit from above: a blue-green underside keeps them apart from the foam behind
  if (type > 1.5 && type < 2.5) color *= mix(vec3(0.5, 0.68, 0.76), vec3(1.15), smoothstep(-0.6, 0.55, vQ.y + (torn - 0.5)));
  // jets: see-through core, bright rim, single drops that flash
  if (type > 2.5) {
    color *= mix(vec3(0.34, 0.46, 0.52), vec3(0.8), smoothstep(0.25, 0.85, r2)) * 0.85 + 1.2 * step(0.965, fract(vInfo.x * 57.0 + wDrift * 1.7));
    alpha *= mix(0.3, 0.8, smoothstep(0.1, 0.7, r2));
  }
  vec3 rainbow = vec3(0.0);
#endif
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha + rainbow, alpha);
}`;

export function createSpray({ name, builder, mist, uniforms, common, skyGlsl, grab, order }) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const material = new THREE.ShaderMaterial({
    name, uniforms, defines: { SW_WORLD: '', SW_MIST: mist ? 1 : 0, SW_GRAB: grab ? 1 : 0 },
    vertexShader: skyGlsl + VERTEX, fragmentShader: common + FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.userData.world = material.userData.world = true;
  let full = 0, bytes = 0;

  // Instances are shuffled once, so drawing a part of them thins every source evenly.
  function fill(share) {
    geometry.dispose();
    for (const key in PARTICLE_LAYOUT) geometry.deleteAttribute(key);
    const n = builder.count, order_ = Array.from({ length: n }, (_, i) => i);
    let s = 0x1234567;
    for (let i = n - 1; i > 0; i--) { s = Math.imul(s, 1664525) + 1013904223 >>> 0; const j = s % (i + 1); [order_[i], order_[j]] = [order_[j], order_[i]]; }
    for (const [key, size] of Object.entries(PARTICLE_LAYOUT)) {
      const out = new Float32Array(n * size);
      order_.forEach((from, i) => { for (let k = 0; k < size; k++) out[i * size + k] = builder.data[key][from * size + k]; });
      geometry.setAttribute(key, new THREE.InstancedBufferAttribute(out, size));
    }
    full = Math.round(n * share);
    geometry.instanceCount = full;
    bytes = geometryBytes(geometry);
    geometry._maxInstanceCount = undefined;
  }

  return {
    mesh, fill,
    get count() { return full; },
    get bytes() { return bytes; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}
