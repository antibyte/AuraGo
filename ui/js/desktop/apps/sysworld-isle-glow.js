// Light in the air round the islands, in world metres: the lighthouse's two turning beams (light scattered along the
// view through a soft-edged cone), their glitter on the water, and the halos of lanterns, lamps and gold.
import * as THREE from 'three';

export const BEAM_SECONDS = 12, BEAM_REACH = 190;
const W0 = .6, SPREAD = .033;

const additive = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
function mesh(geometry, material, name, order) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name; m.userData.world = true; m.frustumCulled = false; m.renderOrder = order;
  m.castShadow = false; m.receiveShadow = false;
  return m;
}

const BEAM_VERTEX = /* glsl */`
varying vec3 vWorld;
void main(){
  vec4 p = modelMatrix * vec4(position, 1.0);
  vWorld = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;
// The nearest approach of the view ray to the beam's axis gives, for a Gaussian cross-section, the light met on the
// way through it in closed form: no hard cone, brighter the more one looks along it.
const BEAM_FRAGMENT = /* glsl */`
uniform vec3 uFrom, uAxis;
uniform float uStrength, uTime, uAir, uReach;
varying vec3 vWorld;
void main(){
  vec3 d = normalize(vWorld - cameraPosition), w = cameraPosition - uFrom;
  float b = dot(d, uAxis), dw = dot(d, w), uw = dot(uAxis, w), den = max(1.0 - b * b, 0.004);
  float s = clamp((uw - b * dw) / den, 0.0, uReach);
  float t = max(b * s - dw, 0.0);
  float wide = ${W0.toFixed(3)} + ${SPREAD.toFixed(4)} * s;
  float r = length(cameraPosition + d * t - uFrom - uAxis * s) / wide;
  float along = s / uReach;
  float light = exp(-r * r * 1.7) * min(1.0 / sqrt(den), 5.0) * pow(1.1 / wide, 0.62)
    * smoothstep(0.6, 4.5, s) * (1.0 - along) * (1.0 - along);
  // slow banks of damp air drift through it
  float dust = sin(s * 0.19 - uTime * 0.8) * sin(s * 0.043 + uTime * 0.31 + r * 1.7);
  light *= (1.0 + 0.16 * dust) * exp(-max(t - 140.0, 0.0) * uAir);
  gl_FragColor = vec4(vec3(1.0, 0.83, 0.56) * light * uStrength, 0.0);
}`;

const GLINT_VERTEX = /* glsl */`
varying vec2 vUv;
varying vec3 vWorld;
void main(){
  vUv = uv;
  vec4 p = modelMatrix * vec4(position, 1.0);
  vWorld = p.xyz;
  gl_Position = projectionMatrix * viewMatrix * p;
}`;
const GLINT_FRAGMENT = /* glsl */`
uniform float uStrength, uTime;
varying vec2 vUv;
varying vec3 vWorld;
float swiHash(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float swiNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(swiHash(i), swiHash(i + vec2(1.0, 0.0)), f.x), mix(swiHash(i + vec2(0.0, 1.0)), swiHash(i + vec2(1.0)), f.x), f.y); }
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float soft = max(1.0 - dot(p, p), 0.0);
  soft *= soft;
  if (soft < 0.004) discard;
  vec2 q = vWorld.xz;
  float ripple = swiNoise(q * 0.9 + vec2(uTime * 0.7, -uTime * 0.4)) * swiNoise(q * 2.3 - vec2(uTime * 0.9, uTime * 0.5));
  float glint = smoothstep(0.42, 0.72, ripple) * (1.0 - smoothstep(60.0, 260.0, length(vWorld - cameraPosition)));
  gl_FragColor = vec4(vec3(1.0, 0.8, 0.5) * soft * (0.035 + glint * 0.75) * uStrength, 0.0);
}`;

/* The two beams from the lamp at (x, y, z). update(t, strength): t drives the turning (frozen: they stand). */
export function createBeams({ x, y, z, air = .0016 }) {
  const group = new THREE.Group();
  group.name = 'sysworld-isle-beams';
  group.userData.world = true;
  const from = new THREE.Vector3(x, y, z), time = { value: 0 }, haze = { value: air };
  const far = W0 + SPREAD * BEAM_REACH;
  const cone = new THREE.CylinderGeometry(far * 2.1, W0 * 2.1, BEAM_REACH, 28, 1, false);
  cone.rotateZ(-Math.PI / 2);
  cone.translate(BEAM_REACH / 2, 0, 0);
  const water = new THREE.PlaneGeometry(64, 17);
  water.rotateX(-Math.PI / 2);
  const fans = [0, 1].map(i => {
    const beam = new THREE.ShaderMaterial({ name: 'sysworld-isle-beam', vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT,
      uniforms: { uFrom: { value: from }, uAxis: { value: new THREE.Vector3(1, 0, 0) }, uStrength: { value: 0 }, uTime: time, uAir: haze, uReach: { value: BEAM_REACH } }, ...additive });
    const glint = new THREE.ShaderMaterial({ name: 'sysworld-isle-beam-water', vertexShader: GLINT_VERTEX, fragmentShader: GLINT_FRAGMENT,
      uniforms: { uStrength: { value: 0 }, uTime: time }, ...additive });
    const shaft = mesh(cone, beam, 'sysworld-isle-beam-' + i, 30), sea = mesh(water, glint, 'sysworld-isle-beam-water-' + i, 12);
    shaft.position.copy(from);
    group.add(shaft, sea);
    return { shaft, sea, beam, glint };
  });
  group.visible = false;
  let angle = .7;
  return {
    group,
    // The horizontal unit vector of fan i, for the flash at the lantern.
    axis: i => fans[i].beam.uniforms.uAxis.value,
    get angle() { return angle; },
    update(t, strength, dt, turning, glitter) {
      group.visible = strength > .002;
      if (!group.visible) return;
      if (turning) { angle = (angle + dt * Math.PI * 2 / BEAM_SECONDS) % (Math.PI * 2); time.value = t % 3600; }
      for (let i = 0; i < 2; i++) {
        const fan = fans[i], a = angle + i * Math.PI, c = Math.cos(a), s = -Math.sin(a);
        fan.shaft.rotation.y = a;
        fan.beam.uniforms.uAxis.value.set(c, 0, s);
        fan.beam.uniforms.uStrength.value = strength * .42;
        fan.sea.visible = glitter;
        fan.sea.position.set(x + c * 62, .34, z + s * 62);
        fan.sea.rotation.y = a;
        fan.glint.uniforms.uStrength.value = strength * .42;
      }
    },
    dispose() {
      for (const fan of fans) { fan.shaft.removeFromParent(); fan.sea.removeFromParent(); fan.beam.dispose(); fan.glint.dispose(); }
      cone.dispose(); water.dispose(); group.removeFromParent();
    },
  };
}

const HALO_VERTEX = /* glsl */`
attribute vec4 aAt;      // centre and size
attribute vec3 aTint;
attribute float aLevel;
uniform float uPull, uGrow;
varying vec2 vUv;
varying vec3 vTint;
varying float vLevel, vSeed;
void main(){
  vec3 toEye = cameraPosition - aAt.xyz;
  float far = length(toEye);
  vec3 centre = aAt.xyz + toEye / max(far, 1e-3) * min(uPull, far * 0.5);
  // never smaller than a few pixels, so a lantern still reads from across the bay
  float size = max(aAt.w, far * uGrow);
  vec3 side = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vec3 p = centre + (side * position.x + up * position.y) * size;
  vUv = position.xy; vTint = aTint; vLevel = aLevel; vSeed = fract(aAt.x * 7.31 + aAt.y * 3.17 + aAt.z * 5.53);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (aLevel <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const HALO_FRAGMENT = /* glsl */`
uniform float uTime, uStar;
varying vec2 vUv;
varying vec3 vTint;
varying float vLevel, vSeed;
void main(){
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  float a = exp(-r2 * 16.0) * 0.9 + exp(-r2 * 3.2) * 0.16;
  if (uStar > 0.5) {
    // a glint: a sharp point with four fine rays that shows for a moment and is gone
    float phase = fract(uTime * (0.21 + 0.23 * vSeed) + vSeed * 7.0);
    float flash = pow(max(sin(phase * 6.2832), 0.0), 9.0);
    float rays = exp(-abs(vUv.x) * 30.0) * exp(-abs(vUv.y) * 2.6) + exp(-abs(vUv.y) * 30.0) * exp(-abs(vUv.x) * 2.6);
    a = (exp(-r2 * 45.0) * 1.6 + rays) * flash;
  }
  a *= (1.0 - smoothstep(0.7, 1.0, r2)) * vLevel;
  gl_FragColor = vec4(vTint * a, 0.0);
}`;

/* spots: [{x, y, z, size (half width, m), tint: [r, g, b]}]. `pull` moves a halo towards the eye so that its own lamp
   does not cut it in half; `grow` is the least size per metre of distance. */
export function createHalos(spots, { time = { value: 0 }, pull = .25, grow = .0022, star = false, order = 18, name = 'sysworld-isle-halos' } = {}) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new Float32Array(spots.length * 4), tint = new Float32Array(spots.length * 3), levels = new Float32Array(spots.length);
  spots.forEach((s, i) => { at.set([s.x, s.y, s.z, s.size], i * 4); tint.set(s.tint, i * 3); });
  geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
  const level = new THREE.InstancedBufferAttribute(levels, 1);
  level.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aLevel', level);
  geometry.instanceCount = spots.length;
  const material = new THREE.ShaderMaterial({ name, vertexShader: HALO_VERTEX, fragmentShader: HALO_FRAGMENT,
    uniforms: { uTime: time, uPull: { value: pull }, uGrow: { value: grow }, uStar: { value: star ? 1 : 0 } }, ...additive });
  const halos = mesh(geometry, material, name, order);
  halos.visible = false;
  let lit = 0;
  return {
    mesh: halos,
    set(i, value) {
      const v = Math.fround(value);
      if (levels[i] === v) return;
      if (!levels[i] && v > 0) lit++; else if (levels[i] && !(v > 0)) lit--;
      levels[i] = v; level.needsUpdate = true;
      halos.visible = lit > 0;
    },
    dispose() { halos.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
