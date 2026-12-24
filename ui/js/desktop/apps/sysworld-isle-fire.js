// Fire for the island bowls and lamps, all in world metres: flame tongues (upright billboards whose shape and heat are
// worked out per pixel), the glowing coals under them, rising embers, a soft pool of light for the tier without a real
// light, and the shimmer of hot air (it copies the picture behind the fire and bends it). Nothing is added or removed
// per frame: levels and `visible` do all the work.
import * as THREE from 'three';

const NOISE = /* glsl */`
float swiHash(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float swiNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(swiHash(i), swiHash(i + vec2(1.0, 0.0)), f.x), mix(swiHash(i + vec2(0.0, 1.0)), swiHash(i + vec2(1.0)), f.x), f.y); }
float swiFbm(vec2 p){ return swiNoise(p) * 0.55 + swiNoise(p * 2.13 + 7.1) * 0.3 + swiNoise(p * 4.31 + 3.7) * 0.15; }`;

const FLAME_VERTEX = /* glsl */`
attribute vec3 aBase;
attribute vec3 aShape;   // half width, height, seed
attribute float aLevel;
uniform float uTime;
varying vec2 vUv;
varying float vSeed, vLevel;
void main(){
  float level = aLevel, seed = aShape.z, t = uTime + seed * 17.0;
  vUv = vec2(position.x, position.y); vSeed = seed; vLevel = level;
  vec3 toEye = cameraPosition - aBase;
  vec3 side = normalize(vec3(toEye.z, 0.0, -toEye.x) + vec3(1e-5, 0.0, 0.0));
  // seen from above, the flame leans with the eye a little, so it never collapses to a line
  vec3 camUp = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, 0.28));
  float tall = aShape.y * (0.25 + 0.75 * level) * (0.9 + 0.16 * sin(t * 7.3) * sin(t * 3.1 + 1.7));
  float wide = aShape.x * (0.55 + 0.45 * level);
  float lean = sin(t * 1.9 + position.y * 2.3) * 0.11 + sin(t * 0.63) * 0.09;
  vec3 p = aBase + side * (position.x * wide * 1.25 + lean * position.y * position.y * tall * 0.45) + up * (position.y * tall);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (level <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FLAME_FRAGMENT = /* glsl */`
uniform float uTime, uGain;
varying vec2 vUv;
varying float vSeed, vLevel;
${NOISE}
void main(){
  float t = uTime + vSeed * 17.0, y = vUv.y, x = vUv.x * 1.25;
  float slow = swiFbm(vec2(x * 1.3 + vSeed * 9.0, y * 2.1 - t * 2.3));
  float fast = swiFbm(vec2(x * 3.0 - vSeed * 5.0, y * 4.4 - t * 4.6));
  // the column sways and tears more the higher it gets
  float wx = x + ((slow - 0.5) * 1.5 + (fast - 0.5) * 0.55) * (0.15 + y);
  float wy = y + (slow - 0.5) * 0.34 * y + (fast - 0.5) * 0.2 * y;
  // a round foot, then a long taper to a point
  float width = 0.74 * sqrt(clamp(wy / 0.17, 0.0, 1.0)) * pow(max(1.0 - wy, 0.0), 0.8) + 1e-4;
  float across = abs(wx) / width;
  float body = 1.0 - smoothstep(0.45, 1.08, across);
  // holes and torn-off tongues towards the tip
  body *= 1.0 - smoothstep(0.34, 0.74, swiFbm(vec2(wx * 2.4 + vSeed, wy * 3.3 - t * 3.4)) * (0.25 + wy * 0.95));
  body *= (1.0 - smoothstep(0.8, 1.0, wy)) * smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.86, 1.0, abs(vUv.x)));
  if (body < 0.004) discard;
  float heat = clamp(body * (1.12 - wy * 1.05) * (0.86 + 0.28 * fast), 0.0, 1.0);
  float core = (1.0 - smoothstep(0.1, 0.62, across)) * (1.0 - smoothstep(0.12, 0.52, wy)) * body;
  vec3 colour = mix(vec3(0.34, 0.018, 0.0), vec3(1.5, 0.19, 0.004), smoothstep(0.04, 0.3, heat));
  colour = mix(colour, vec3(3.0, 0.78, 0.035), smoothstep(0.28, 0.6, heat));
  colour = mix(colour, vec3(4.3, 1.9, 0.22), smoothstep(0.55, 0.82, heat));
  colour = mix(colour, vec3(5.2, 3.6, 1.3), core * smoothstep(0.45, 0.9, heat));
  // the thin blue of the gas right at the wood
  colour += vec3(0.03, 0.14, 0.75) * (1.0 - smoothstep(0.02, 0.17, y)) * smoothstep(0.35, 0.9, across);
  float fade = smoothstep(0.0, 0.25, vLevel);
  gl_FragColor = vec4(colour * body * uGain * fade, clamp(body * 0.62, 0.0, 1.0) * fade);
}`;

function mesh(geometry, material, name, order) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name; m.userData.world = true; m.frustumCulled = false; m.renderOrder = order;
  m.castShadow = false; m.receiveShadow = false;
  return m;
}
const premultiplied = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
const quad = (bottom = 0) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, bottom, 0, 1, bottom, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

// spots: [{x, y, z, w (half width), h, seed}]. setLevel(i, 0..1) lights one of them.
export function createFlames(spots, { time, gain, order = 14, name = 'sysworld-isle-flames' }) {
  const geometry = quad(), base = new Float32Array(spots.length * 3), shape = new Float32Array(spots.length * 3), levels = new Float32Array(spots.length);
  spots.forEach((s, i) => { base.set([s.x, s.y, s.z], i * 3); shape.set([s.w, s.h, s.seed], i * 3); });
  geometry.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3));
  geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(shape, 3));
  const level = new THREE.InstancedBufferAttribute(levels, 1);
  level.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aLevel', level);
  geometry.instanceCount = spots.length;
  const material = new THREE.ShaderMaterial({ name, uniforms: { uTime: time, uGain: gain }, vertexShader: FLAME_VERTEX, fragmentShader: FLAME_FRAGMENT,
    side: THREE.DoubleSide, forceSinglePass: true, ...premultiplied });
  const flames = mesh(geometry, material, name, order);
  flames.visible = false;
  let lit = 0;
  return {
    mesh: flames,
    setLevel(i, value) {
      if (levels[i] === Math.fround(value)) return;
      if (!levels[i] && value > 0) lit++; else if (levels[i] && !(value > 0)) lit--;
      levels[i] = value; level.needsUpdate = true;
    },
    get lit() { return lit > 0; },
    dispose() { flames.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}

const SPARK_VERTEX = /* glsl */`
attribute vec4 aSeed;
uniform float uTime, uLevel, uSize;
uniform vec3 uOrigin;
varying vec2 vUv;
varying float vLife, vA;
void main(){
  float rate = 0.3 + 0.45 * aSeed.x, clock = uTime * rate + aSeed.y;
  float life = fract(clock), turn = floor(clock);
  float roll = fract(sin(turn * 12.9898 + aSeed.w * 78.233) * 43758.5453);
  float a = aSeed.w * 6.2832 + roll * 6.2832;
  vec3 p = uOrigin;
  p.x += cos(a) * uSize * (0.12 + 0.2 * life) * aSeed.z + sin(uTime * 2.1 + a * 3.0 + life * 7.0) * 0.14 * life;
  p.z += sin(a) * uSize * (0.12 + 0.2 * life) * aSeed.z + cos(uTime * 1.7 + a * 5.0 + life * 6.0) * 0.14 * life;
  p.y += 0.12 + life * (0.9 + 1.7 * aSeed.z) * uSize;
  vec3 side = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
  float s = 0.0085 * (1.0 - 0.6 * life);
  p += side * position.x * s + up * (position.y - 0.5) * s * 4.2;
  vUv = vec2(position.x, position.y * 2.0 - 1.0); vLife = life;
  vA = uLevel * step(roll, 0.62) * smoothstep(0.0, 0.07, life) * (1.0 - smoothstep(0.55, 1.0, life)) * (0.65 + 0.35 * sin(uTime * 23.0 + a * 9.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const SPARK_FRAGMENT = /* glsl */`
varying vec2 vUv;
varying float vLife, vA;
void main(){
  float a = vA * max(1.0 - dot(vUv, vUv), 0.0);
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(vec3(6.0, 2.6, 0.55), vec3(1.8, 0.22, 0.01), vLife) * a, 0.0);
}`;

const BED_FRAGMENT = /* glsl */`
uniform float uTime, uLevel, uGain;
varying vec2 vUv;
${NOISE}
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  // lumps of charcoal with fire in the gaps between them
  vec2 q = p * 4.2 + vec2(swiNoise(p * 3.0), swiNoise(p * 3.0 + 5.0)) * 1.4;
  vec2 cell = floor(q), f = fract(q);
  float near = 9.0, second = 9.0, id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(swiHash(cell + g), swiHash(cell + g + 17.0));
    float d = length(g + o - f);
    if (d < near) { second = near; near = d; id = swiHash(cell + g + 3.0); } else if (d < second) second = d;
  }
  float gap = 1.0 - smoothstep(0.02, 0.32, second - near);
  float breathe = 0.55 + 0.45 * sin(uTime * (1.3 + 2.0 * id) + id * 40.0);
  float hot = (gap * (0.55 + 0.45 * swiNoise(q * 1.7 + uTime * 0.9)) + 0.4 * breathe * smoothstep(0.55, 0.9, id)) * (1.0 - smoothstep(0.35, 1.0, r));
  vec3 colour = vec3(0.012, 0.009, 0.008) + vec3(3.4, 0.72, 0.05) * hot * hot * 1.5 * uGain + vec3(0.05, 0.045, 0.04) * gap * (1.0 - hot);
  float a = (1.0 - smoothstep(0.82, 1.0, r + (swiNoise(p * 6.0) - 0.5) * 0.25)) * smoothstep(0.0, 0.3, uLevel);
  if (a < 0.01) discard;
  gl_FragColor = vec4(colour * mix(0.25, 1.0, uLevel) * a, a);
}`;
const FLAT_VERTEX = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;

const POOL_FRAGMENT = /* glsl */`
uniform float uLevel, uFlicker;
varying vec2 vUv;
void main(){
  float r = length(vUv * 2.0 - 1.0), a = max(1.0 - r, 0.0);
  a = a * a * a * uLevel * uFlicker;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.9, 0.36, 0.09) * a, 0.0);
}`;

const HAZE_VERTEX = /* glsl */`
uniform vec3 uOrigin;
uniform float uSize;
varying vec2 vUv;
varying float vDistance;
void main(){
  vec3 toEye = cameraPosition - uOrigin;
  vec3 side = normalize(vec3(toEye.z, 0.0, -toEye.x) + vec3(1e-5, 0.0, 0.0));
  vec3 p = uOrigin + side * position.x * uSize * 0.55 + vec3(0.0, uSize * (0.45 + position.y * 1.7), 0.0);
  vUv = position.xy;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDistance = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const HAZE_FRAGMENT = /* glsl */`
uniform sampler2D uScene;
uniform vec2 uSize2;
uniform float uTime, uLevel;
varying vec2 vUv;
varying float vDistance;
${NOISE}
void main(){
  float mask = (1.0 - smoothstep(0.35, 1.0, abs(vUv.x))) * smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y)) * uLevel;
  if (mask < 0.01) discard;
  vec2 q = vec2(vUv.x * 3.2, vUv.y * 5.0 - uTime * 3.1);
  vec2 bend = vec2(swiFbm(q) - 0.5, swiFbm(q + 9.3) - 0.5);
  vec2 uv = gl_FragCoord.xy / uSize2 + bend * mask * 0.022 / max(vDistance * 0.45, 1.0);
  gl_FragColor = vec4(texture2D(uScene, clamp(uv, 0.001, 0.999)).rgb, smoothstep(0.0, 0.25, mask));
}`;

// The copy of what was drawn so far, taken just before the shimmer itself is drawn (as sysworld-post.js grabs for the water).
function createShimmer(origin, size, time) {
  const uniforms = { uOrigin: { value: origin }, uSize: { value: size }, uScene: { value: null }, uSize2: { value: new THREE.Vector2(1, 1) }, uTime: time, uLevel: { value: 0 } };
  const geometry = new THREE.PlaneGeometry(2, 1);
  geometry.translate(0, .5, 0);
  const material = new THREE.ShaderMaterial({ name: 'sysworld-isle-shimmer', uniforms, vertexShader: HAZE_VERTEX, fragmentShader: HAZE_FRAGMENT, transparent: true, depthWrite: false });
  const haze = mesh(geometry, material, 'sysworld-isle-shimmer', 40);
  haze.visible = false;
  let copy = null;
  haze.onBeforeRender = renderer => {
    const source = renderer.getRenderTarget?.();
    uniforms.uScene.value = null;
    if (!source) return;
    const gl = renderer.getContext();
    if (!copy || copy.width !== source.width || copy.height !== source.height) {
      copy?.dispose();
      copy = new THREE.WebGLRenderTarget(source.width, source.height, { depthBuffer: false, type: source.texture.type });
      renderer.initRenderTarget(copy);
    }
    const from = renderer.properties.get(source), to = renderer.properties.get(copy);
    const read = from.__webglMultisampledFramebuffer || from.__webglFramebuffer;
    const scissor = gl.isEnabled(gl.SCISSOR_TEST);
    if (scissor) gl.disable(gl.SCISSOR_TEST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.__webglFramebuffer);
    gl.blitFramebuffer(0, 0, source.width, source.height, 0, 0, source.width, source.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    renderer.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    renderer.state.bindFramebuffer(gl.FRAMEBUFFER, read);
    if (scissor) gl.enable(gl.SCISSOR_TEST);
    uniforms.uScene.value = copy.texture;
    uniforms.uSize2.value.set(source.width, source.height);
  };
  return {
    mesh: haze, uniforms,
    dispose() { haze.removeFromParent(); geometry.dispose(); material.dispose(); copy?.dispose(); copy = null; },
  };
}

// The flame tongues of a bowl of radius `size` (metres) around (x, y, z).
export function bowlSpots(x, y, z, size) {
  const spots = [{ x, y, z, w: size * .5, h: size * 1.75, seed: .11 }];
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + .4, r = size * (i % 2 ? .34 : .46);
    spots.push({ x: x + Math.cos(a) * r, y: y - .015, z: z + Math.sin(a) * r, w: size * (.24 + .05 * (i % 3)), h: size * (.72 + .2 * ((i * 2) % 3)), seed: .23 + .13 * i });
  }
  return spots;
}

/* One fire in a bowl: flames, coals, embers, the light pool and the shimmer. (x, y, z): where the flames stand;
   size: radius of the flame bed; ground: height of the floor around the bowl. */
export function createBowlFire({ x, y, z, size, ground, seed = 1 }) {
  const group = new THREE.Group();
  group.name = 'sysworld-isle-fire';
  group.userData.world = true;
  group.visible = false;
  const time = { value: seed * 31 }, gain = { value: 1 }, level = { value: 0 }, flicker = { value: 1 };
  const flames = createFlames(bowlSpots(x, y, z, size), { time, gain });
  const origin = new THREE.Vector3(x, y, z);

  const bedGeometry = new THREE.CircleGeometry(size * .78, 40);
  bedGeometry.rotateX(-Math.PI / 2);
  const bedMaterial = new THREE.ShaderMaterial({ name: 'sysworld-isle-coals', uniforms: { uTime: time, uLevel: level, uGain: gain }, vertexShader: FLAT_VERTEX, fragmentShader: BED_FRAGMENT, ...premultiplied });
  const bed = mesh(bedGeometry, bedMaterial, 'sysworld-isle-coals', 13);
  bed.position.set(x, y - .012, z);

  const sparkGeometry = quad(), count = 56, seeds = new Float32Array(count * 4);
  for (let i = 0, s = seed * 7919 + 1; i < count * 4; i++) { s = (s * 16807) % 2147483647; seeds[i] = s / 2147483647; }
  sparkGeometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  sparkGeometry.instanceCount = count;
  const sparkMaterial = new THREE.ShaderMaterial({ name: 'sysworld-isle-embers', uniforms: { uTime: time, uLevel: level, uOrigin: { value: origin }, uSize: { value: size * 2.2 } },
    vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT, side: THREE.DoubleSide, forceSinglePass: true, ...premultiplied });
  const sparks = mesh(sparkGeometry, sparkMaterial, 'sysworld-isle-embers', 16);

  const poolGeometry = new THREE.PlaneGeometry(size * 11, size * 11);
  poolGeometry.rotateX(-Math.PI / 2);
  const poolMaterial = new THREE.ShaderMaterial({ name: 'sysworld-isle-glow-pool', uniforms: { uLevel: level, uFlicker: flicker }, vertexShader: FLAT_VERTEX, fragmentShader: POOL_FRAGMENT,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...premultiplied });
  const pool = mesh(poolGeometry, poolMaterial, 'sysworld-isle-glow-pool', 2);
  pool.position.set(x, ground + .02, z);

  const shimmer = createShimmer(origin, size * 1.6, time);
  group.add(pool, bed, flames.mesh, sparks, shimmer.mesh);
  flames.mesh.visible = true;
  const count7 = 7;
  return {
    group, x, y, z, size,
    // dt: seconds of flame time; lit: 0..1; night: 0..1; distance from the eye; detail: {embers, shimmer, pool, calm}
    update(dt, lit, night, distance, detail, flickerValue) {
      time.value = (time.value + dt * (detail.calm ? .3 : 1)) % 3600;
      group.visible = lit > 0 && distance < 320;
      if (!group.visible) return;
      level.value = lit;
      // against a bright day the same flame needs more light of its own
      gain.value = 1.1 - .4 * night;
      flicker.value = flickerValue;
      // the side tongues catch one after another
      for (let i = 0; i < count7; i++) flames.setLevel(i, Math.min(1, Math.max(0, lit * 1.6 - i * .09)));
      bed.visible = distance < 90;
      sparks.visible = detail.embers && !detail.calm && distance < 90;
      pool.visible = detail.pool;
      shimmer.mesh.visible = detail.shimmer && !detail.calm && lit > .5 && distance < 45;
      shimmer.uniforms.uLevel.value = lit;
    },
    off() { group.visible = false; for (let i = 0; i < count7; i++) flames.setLevel(i, 0); level.value = 0; },
    dispose() {
      flames.dispose(); shimmer.dispose();
      for (const one of [bed, sparks, pool]) { one.removeFromParent(); one.geometry.dispose(); one.material.dispose(); }
      group.removeFromParent();
    },
  };
}
