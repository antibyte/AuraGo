// Spray of the race boat: sheets off both chines, the rooster tail behind the drive, bursts when the hull slaps down,
// a skirt on the outer side of a hard turn and a fine mist that hangs and drifts.
//
// createBoatSpray({uniforms, sky}) -> {mesh, step(dt, state|null), dispose()}
//   uniforms: the sea light (nature.seaLight: sunDir, sunLight, wind, tier); sky: the sky of the current tier
//   (nature.sky, a getter). The scene adds `mesh` once, in world space.
//
// One instanced mesh with a ring of particles. A particle is written once when it is born; its flight (gravity, air
// drag, wind) is a function of the clock in the vertex shader, so a frame costs only the new ones.
import * as THREE from 'three';

export const sprayCounts = Object.freeze({ low: 160, medium: 420, high: 900, ultra: 1600 });
const CAPACITY = sprayCounts.ultra;
const SHEET = 0, ROOSTER = 1, BURST = 2, SKIRT = 3, MIST = 4, DROP = 5;
// half beam of the chine along the hull, from the bow backwards (metres from the middle)
const CHINE = [[2.9, .42], [2.0, .82], [1.0, 1.05], [0, 1.13], [-1.5, 1.17], [-3.2, 1.1]];

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function chineAt(x) {
  for (let i = 1; i < CHINE.length; i++) if (x >= CHINE[i][0]) {
    const [x0, w0] = CHINE[i - 1], [x1, w1] = CHINE[i];
    return w1 + (w0 - w1) * clamp((x - x1) / (x0 - x1), 0, 1);
  }
  return CHINE[CHINE.length - 1][1];
}

// Four tiles of thrown water: clusters of drops of many sizes, drawn out along the way, and thin torn threads.
// Red is how much water there is, green a soft round cloud for the mist.
function waterTexture() {
  const tile = 128, size = tile * 2, data = new Uint8Array(size * size * 4);
  const water = new Float32Array(size * size);
  let seed = 0x5eed;
  const random = () => { seed = Math.imul(seed, 1664525) + 1013904223 >>> 0; return seed / 4294967296; };
  const around = () => (random() + random() + random() - 1.5) / 1.5;
  const blot = (ox, oy, x, y, rx, ry, strength) => {
    const x0 = Math.max(0, Math.floor(x - rx - 1)), x1 = Math.min(tile - 1, Math.ceil(x + rx + 1));
    const y0 = Math.max(0, Math.floor(y - ry - 1)), y1 = Math.min(tile - 1, Math.ceil(y + ry + 1));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const d = Math.hypot((px - x) / rx, (py - y) / ry);
      if (d >= 1) continue;
      const i = (oy + py) * size + ox + px;
      water[i] += strength * (1 - d * d);
    }
  };
  for (let n = 0; n < 4; n++) {
    const ox = (n & 1) * tile, oy = (n >> 1) * tile, c = tile / 2;
    // the body of the clump: many small soft parts
    for (let i = 0; i < 70; i++) blot(ox, oy, c + around() * tile * .34, c + around() * tile * .4, 4 + random() * 9, 6 + random() * 14, .14 + random() * .12);
    // drops
    for (let i = 0; i < 230; i++) {
      const r = .8 + Math.pow(random(), 3) * 3.6;
      blot(ox, oy, c + around() * tile * .46, c + around() * tile * .48, r, r * (1.2 + random() * 1.6), .45 + random() * .55);
    }
    // threads
    for (let i = 0; i < 9; i++) {
      let x = c + around() * tile * .3, y = c + around() * tile * .3;
      const lean = around() * 1.2;
      for (let k = 0; k < 6; k++) { blot(ox, oy, x, y, 2, 3.4, .14); x += lean + around() * 2.2; y += 3; }
    }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, u = ((x % tile) + .5) / tile * 2 - 1, v = ((y % tile) + .5) / tile * 2 - 1;
    const rim = 1 - smooth(.62, .98, Math.hypot(u, v));
    // never quite full: a clump that runs into white has no form left to light
    data[i * 4] = Math.round((1 - Math.exp(-water[i] * .62)) * rim * 255);
    data[i * 4 + 1] = Math.round(Math.pow(Math.max(0, 1 - u * u - v * v), 1.7) * 255);
    data[i * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const VERTEX = /* glsl */`
attribute vec4 aStart;   // place of birth, time of birth
attribute vec4 aVel;     // velocity, life (s)
attribute vec4 aData;    // size (m), seed, kind, water level at birth
uniform float uTime, uPixel;
uniform vec2 uWind, uCarry;
varying vec2 vUv; varying vec4 vInfo; varying vec3 vWorld; varying vec3 vSkyUp; varying float vViewZ; varying vec4 vAxis; varying float vLevel;
void main(){
  float age = uTime - aStart.w, life = aVel.w, t = age / life;
  if (life <= 0.0 || t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float size = aData.x, seed = aData.y, kind = aData.z;
  // linear air drag towards the wind, closed form
  float k = kind == 4.0 ? 2.6 : kind == 5.0 ? 0.35 : kind == 1.0 ? 0.75 : 1.15;
  float g = kind == 4.0 ? -1.1 : -9.81;
  vec3 wind = vec3(uWind.x, 0.0, uWind.y);
  float decay = exp(-k * age), reach = (1.0 - decay) / k;
  vec3 pull = vec3(0.0, g / k, 0.0);
  vec3 p = aStart.xyz + wind * age + (aVel.xyz - wind) * reach + pull * (age - reach);
  vec3 velocity = wind + (aVel.xyz - wind) * decay + pull * (1.0 - decay);
  float grow = size * (kind == 4.0 ? 0.6 + 1.4 * t : kind == 5.0 ? 1.0 : 0.6 + 0.75 * sqrt(t));
  float fade = smoothstep(0.0, kind == 4.0 ? 0.25 : 0.07, t) * (1.0 - smoothstep(kind == 4.0 ? 0.35 : 0.55, 1.0, t));
  vec4 view = viewMatrix * vec4(p, 1.0);
  // never thinner than a pixel and a half: fainter instead, so far spray does not sparkle
  float least = -view.z * uPixel * 1.5;
  if (grow < least) { fade *= grow / least; grow = least; }
  // streaks follow the arc of the water as seen from the boat, not the boat's own run
  vec3 along = (viewMatrix * vec4(velocity - vec3(uCarry.x, 0.0, uCarry.y) * 0.82, 0.0)).xyz;
  float across = length(along.xy);
  vec2 axis = across > 0.05 ? along.xy / across : vec2(0.0, 1.0);
  // drawn out along the flight, as the eye sees moving water
  float stretch = kind == 4.0 ? grow * 0.5 : min(across * (kind == 5.0 ? 0.022 : 0.06), grow * (kind == 5.0 ? 4.5 : 2.0));
  vec2 q = position.xy;
  vec2 side = vec2(axis.y, -axis.x);
  vec3 offset = vec3(side * q.x * grow + axis * q.y * (grow + stretch), 0.0);
  view.xy += offset.xy;
  vWorld = p + (vec4(offset, 0.0) * viewMatrix).xyz;
  // spread over a longer streak there is less water in every place
  fade *= mix(1.0, grow / (grow + stretch), 0.55);
  vUv = q; vAxis = vec4(side, axis);
  vInfo = vec4(seed, t, kind, fade);
  vViewZ = -view.z; vLevel = aData.w;
  vSkyUp = skyRadiance(vec3(0.0, 1.0, 0.0));
  gl_Position = projectionMatrix * view;
}`;

const FRAGMENT = /* glsl */`
uniform sampler2D uWater;
uniform vec3 uSunDir, uSunLight;
uniform float uTime;
varying vec2 vUv; varying vec4 vInfo; varying vec3 vWorld; varying vec3 vSkyUp; varying float vViewZ; varying vec4 vAxis; varying float vLevel;
void main(){
  float seed = vInfo.x, t = vInfo.y, kind = vInfo.z;
  float tile = floor(seed * 3.999);
  vec2 corner = vec2(mod(tile, 2.0), floor(tile / 2.0)) * 0.5;
  vec2 uv = vUv * 0.5 + 0.5;
  if (fract(seed * 7.0) > 0.5) uv.x = 1.0 - uv.x;
  float amount, body = 0.6, relief = 0.5;
  vec3 sunView = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
  if (kind == 4.0) {
    float cloud = texture(uWater, corner + uv * 0.5).g;
    float torn = texture(uWater, corner + clamp(uv * 0.8 + 0.2 * fract(seed * vec2(3.0, 11.0)), 0.0, 1.0) * 0.5).r;
    amount = cloud * smoothstep(0.02, 0.6, torn) * 0.16;
  } else if (kind == 5.0) {
    // a single drop is a faint soft dash, brighter drops read as confetti
    // gone before they touch the sea: a fallen drop lying on the water looks like a paper dot
    amount = smoothstep(0.0, 0.8, 1.0 - dot(vUv, vUv)) * (0.22 + 0.34 * fract(vInfo.y * 31.0)) * smoothstep(vLevel, vLevel + 0.4, vWorld.y)
      * smoothstep(5.0, 13.0, vViewZ);
  } else {
    // the clump opens as it flies: what is thin in it goes first, what is left is separate drops
    // a sharper mip than the distance asks for: drops must stay drops and not melt into a soft cloud
    body = texture(uWater, corner + uv * 0.5, -1.1).r;
    // every clump lets some of the others through: many of them pile up to white water without becoming a flat plate
    amount = smoothstep(t * 0.4 + 0.05, t * 0.4 + 0.45, body) * (0.35 + 0.65 * body) * (kind == 0.0 ? 0.5 : 0.56);
    // the clump's own form: brighter where it falls away towards the sun, shaded behind its thick parts
    vec2 sunward = vec2(dot(sunView.xy, vAxis.xy), dot(sunView.xy, vAxis.zw));
    if (fract(seed * 7.0) > 0.5) sunward.x = -sunward.x;
    relief = clamp(0.5 + 1.9 * (body - texture(uWater, corner + clamp(uv + sunward * 0.07, 0.0, 1.0) * 0.5, -0.4).r), 0.0, 1.0);
  }
  // fade near the camera and where it goes back into the water
  float alpha = amount * vInfo.w * smoothstep(0.7, 3.5, vViewZ) * smoothstep(vLevel - 0.22, vLevel + 0.14, vWorld.y);
  if (alpha < 0.004) discard;
  // a clump is lit like a soft ball: its side towards the sun bright, the other in shadow
  vec2 lean = vAxis.xy * vUv.x + vAxis.zw * vUv.y;
  float facing = clamp(dot(vec3(lean, sqrt(max(1.0 - dot(vUv, vUv), 0.0))), sunView), -1.0, 1.0);
  vec3 ray = normalize(vWorld - cameraPosition);
  float toward = max(dot(ray, uSunDir), 0.0);
  float day = smoothstep(-0.02, 0.08, uSunDir.y) * 0.85 + 0.15;
  // forward scattering: water thrown between the eye and a low sun glows
  float lit = (0.35 + 0.65 * relief) * (0.5 + 0.5 * facing) * (0.7 + 0.6 * fract(seed * 23.7));
  vec3 color = vSkyUp * (0.5 + 0.3 * relief) + uSunLight * day * (0.03 + 0.25 * lit + 0.55 * pow(toward, 10.0) * (0.4 + 0.6 * relief) + 0.1 * pow(toward, 2.0));
  color *= vec3(0.8, 0.85, 0.87) * (0.8 + 0.2 * smoothstep(-0.8, 0.6, vUv.y));
  // thin water is clear and takes the sea's blue-green, only where it is thick it is white
  color *= mix(vec3(0.62, 0.8, 0.9), vec3(1.08), smoothstep(0.12, 0.85, body));
  // low over the sea it stands in the shade of the water above it and in the sea's own colour
  color *= mix(vec3(0.66, 0.8, 0.88), vec3(1.0), smoothstep(0.0, 0.9, vWorld.y - vLevel));
  // single drops flash in the sun
  if (kind == 5.0) color += uSunLight * day * step(0.8, fract(seed * 57.0 + uTime * 2.3)) * 0.35;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
}`;

export function createBoatSpray(source = {}) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const start = new Float32Array(CAPACITY * 4), vel = new Float32Array(CAPACITY * 4), data = new Float32Array(CAPACITY * 4);
  const attributes = [['aStart', start], ['aVel', vel], ['aData', data]].map(([name, array]) => {
    const attribute = new THREE.InstancedBufferAttribute(array, 4);
    attribute.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(name, attribute);
    // two ranges are reused: the newly born, and their second part where the ring wraps
    return { attribute, ranges: [{ start: 0, count: 0 }, { start: 0, count: 0 }] };
  });
  geometry.instanceCount = 0;
  const mesh = new THREE.Mesh(geometry);
  mesh.name = 'boat-spray'; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 11; mesh.userData.world = true;

  let material = null, builtFor = null, texture = null;
  const own = {
    uTime: { value: 0 }, uPixel: { value: .001 }, uWind: { value: new THREE.Vector2() }, uCarry: { value: new THREE.Vector2() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunLight: { value: new THREE.Color(1, 1, 1) }, uWater: { value: null },
  };
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const height = renderer.getRenderTarget()?.height || renderer.domElement.height;
    own.uPixel.value = 1 / Math.max(1, camera.projectionMatrix.elements[5] * height * .5);
  };

  // The sky is rebuilt with a change of quality and its GLSL with it.
  function dress() {
    const now = source.sky?.panorama;
    if (!now || now === builtFor) return !!material;
    builtFor = now;
    if (!texture) own.uWater.value = texture = waterTexture();
    material?.dispose();
    material = new THREE.ShaderMaterial({
      name: 'sysworld-boat-spray', uniforms: { ...now.uniforms, ...own }, defines: { SW_WORLD: '' },
      vertexShader: now.GLSL + VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    material.userData.world = true;
    mesh.material = material;
    return true;
  }

  let clock = 0, next = 0, used = 0, born = 0, lastDeath = 0, limit = sprayCounts.high, seed = 0x9a7c;
  const due = [0, 0, 0, 0, 0, 0];
  let level = 0;
  const random = () => { seed = Math.imul(seed, 1664525) + 1013904223 >>> 0; return seed / 4294967296; };
  const spread = () => random() * 2 - 1;

  // ---- birth: the boat's frame of this step, reused ----
  const hull = { x: 0, y: 0, z: 0, fx: 1, fz: 0, vx: 0, vz: 0, dt: 0, pitch: 0 };

  // A particle at hull coordinates (along, side, height), thrown with the velocity (ahead, out, up) in the same frame
  // plus `keep` of the boat's own. It is born somewhere within the last step, so that nothing comes out in lumps.
  function emit(kind, along, side, height, ahead, out, up, keep, size, life) {
    if (born >= limit) return;
    const i = next * 4, past = random() * hull.dt;
    next = (next + 1) % limit; born++;
    used = Math.min(limit, used + 1);
    const { fx, fz } = hull;
    start[i] = hull.x + fx * along - fz * side - hull.vx * past;
    start[i + 1] = hull.y + height + along * hull.pitch;
    start[i + 2] = hull.z + fz * along + fx * side - hull.vz * past;
    start[i + 3] = clock - past;
    vel[i] = hull.vx * keep + fx * ahead - fz * out;
    vel[i + 1] = up;
    vel[i + 2] = hull.vz * keep + fz * ahead + fx * out;
    vel[i + 3] = life;
    data[i] = size; data[i + 1] = random(); data[i + 2] = kind; data[i + 3] = level;
    lastDeath = Math.max(lastDeath, clock + life);
  }

  // how many of `rate` per second are due in this step
  function count(slot, rate, dt) {
    due[slot] += rate * dt;
    const n = Math.floor(due[slot]);
    due[slot] -= n;
    return n;
  }

  function throwWater(dt, state, speed) {
    const planing = smooth(4.5, 17, speed), fast = smooth(16.5, 28, speed), share = limit;
    const turn = smooth(.2, .95, Math.abs(state.slip) / 2.6 + Math.abs(state.rudder) * smooth(7, 19, speed) * .7);
    // the hull slides outwards: positive slip is to starboard
    const outer = state.slip > .1 ? 1 : state.slip < -.1 ? -1 : -Math.sign(state.rudder || 1);
    // particles of bigger tiers are smaller and denser
    const grain = Math.pow(sprayCounts.high / limit, .3);

    if (!state.airborne) {
      for (let side = -1; side <= 1; side += 2) {
        const wash = side < 0 ? state.wash.left : state.wash.right;
        const n = count(side < 0 ? 0 : 1, share * .32 * planing * (.35 + wash * .9), dt);
        for (let i = 0; i < n; i++) {
          // the sheet leaves the chine where the hull meets the water, further forward the slower the boat
          const x = 2.3 - 1.4 * planing - Math.pow(random(), 1.4) * 3.6, z = side * (chineAt(x) + .03);
          const force = (.45 + .55 * planing) * (.55 + .45 * wash);
          emit(SHEET, x, z, .03 + random() * .07, -random() * 1.2, side * (1.4 + random() * 3.6) * force,
            (.9 + random() * 2.8) * force, .74 + random() * .18, (.07 + random() * .13) * grain, .32 + random() * .42);
          if (random() < .6) emit(DROP, x, z, .1, spread() * 1.5, side * (2 + random() * 5.5) * force, (1.2 + random() * 3.6) * force, .72 + random() * .16, .01 + random() * .02, .4 + random() * .55);
        }
      }
      // rooster tail: a narrow, high fan of water behind the drive
      const n = count(2, share * .36 * fast * state.wash.stern, dt);
      for (let i = 0; i < n; i++) {
        const lift = fast * (.6 + .4 * random());
        emit(ROOSTER, -4.75 - random() * .5, spread() * .16, -.02, -1 - random() * 3, spread() * (.5 + random() * .8),
          (4.4 + random() * 4.2) * lift, .7 + random() * .14, (.09 + random() * .15) * grain, .5 + random() * .45);
        if (random() < .5) emit(DROP, -4.9, spread() * .3, .1, -2 - random() * 3, spread() * 2.2, 3 + random() * 4.5, .74, .01 + random() * .018, .6 + random() * .5);
      }
      // churn at the transom at any speed under power
      const churn = count(3, share * .07 * smooth(1.5, 8, speed) * state.wash.stern, dt);
      for (let i = 0; i < churn; i++) emit(SHEET, -4.6 - random() * .5, spread() * .8, -.03, -random() * 2.5, spread() * 1.5, .5 + random() * 1.6, .55, (.08 + random() * .12) * grain, .3 + random() * .3);
      // a hard turn: the outer side throws a tall skirt
      const skirt = count(4, share * .42 * turn * smooth(6, 16, speed), dt);
      for (let i = 0; i < skirt; i++) {
        const x = .8 - random() * 4.8, force = .5 + .5 * turn;
        emit(SKIRT, x, outer * (chineAt(x) + .05), .06, -random() * 2, outer * (3.5 + random() * 5.5) * force,
          (1.8 + random() * 3.6) * force, .74, (.1 + random() * .17) * grain, .45 + random() * .5);
        if (random() < .4) emit(DROP, x, outer * (chineAt(x) + .1), .15, -random() * 2, outer * (4 + random() * 6) * force, (2 + random() * 4) * force, .72, .012 + random() * .02, .6 + random() * .5);
      }
    }
    // fine mist that stays behind and drifts
    const mist = count(5, share * .035 * smooth(9, 24, speed) * (state.airborne ? .35 : 1), dt);
    for (let i = 0; i < mist; i++) emit(MIST, -5 - random() * 3, spread() * 1.3, .15 + random() * .5, -random() * 2, spread() * 2.2, .2 + random() * 1,
      .3 + random() * .2, .35 + random() * .4, .8 + random() * .7);

    if (state.slam > 0) {
      // the hull comes down flat: water flies out on all sides of the forward half
      const hits = Math.floor(share * (.14 + .2 * state.slam));
      for (let i = 0; i < hits; i++) {
        const x = 2.6 - random() * 5.4, side = random() < .5 ? -1 : 1, power = (.45 + .55 * state.slam) * (.4 + .6 * random());
        const fine = random() < .25;
        emit(fine ? DROP : BURST, x, side * (chineAt(x) + .05), .02, spread() * 3 + (x > 1 ? 2 : 0), side * (3 + random() * 7) * power,
          (1.8 + random() * 5.4) * power, .74, fine ? .012 + random() * .022 : (.12 + random() * .22) * grain, .45 + random() * .55);
      }
    }
  }

  // Ranges stay valid until a frame has taken them. After a step that was never drawn the whole ring goes up again.
  let waiting = false;
  mesh.onAfterRender = () => { waiting = false; };
  function upload(from, amount) {
    const late = waiting;
    waiting = true;
    for (const { attribute, ranges } of attributes) {
      attribute.clearUpdateRanges();
      attribute.needsUpdate = true;
      if (late) continue;
      const first = Math.min(amount, limit - from);
      ranges[0].start = from * 4; ranges[0].count = first * 4; attribute.updateRanges.push(ranges[0]);
      if (amount > first) { ranges[1].start = 0; ranges[1].count = (amount - first) * 4; attribute.updateRanges.push(ranges[1]); }
    }
  }

  function empty() {
    next = used = 0; lastDeath = 0; due.fill(0);
    geometry.instanceCount = 0; mesh.visible = false;
  }

  function step(dt, state) {
    // no boat, or no time passes (reduced motion): nothing may hang in the air
    if (!dress() || !state || !(dt > 0)) { if (used) empty(); return; }
    const tier = sprayCounts[source.uniforms?.tier?.value] || sprayCounts.high;
    if (tier !== limit) { limit = tier; empty(); }
    clock += Math.min(dt, .1);
    own.uTime.value = clock;
    const light = source.uniforms;
    if (light?.sunDir) own.uSunDir.value.copy(light.sunDir.value);
    if (light?.sunLight) own.uSunLight.value.copy(light.sunLight.value);
    if (light?.wind) own.uWind.value.copy(light.wind.value);
    const speed = Math.hypot(state.vx, state.vz);
    born = 0;
    own.uCarry.value.set(state.vx, state.vz);
    if (!state.moored && speed > 1.2) {
      hull.x = state.x; hull.z = state.z; hull.vx = state.vx; hull.vz = state.vz; hull.dt = Math.min(dt, .1);
      hull.fx = Math.cos(state.heading); hull.fz = -Math.sin(state.heading);
      hull.y = state.y; hull.pitch = state.pitch;
      level = state.y - .1 * state.planing;
      const from = next;
      throwWater(hull.dt, state, speed);
      if (born) upload(from, born);
    }
    if (clock >= lastDeath) { if (used) empty(); return; }
    geometry.instanceCount = used;
    mesh.visible = true;
  }

  return {
    mesh,
    step,
    // particles that are written into the ring (for tests and measurements)
    get count() { return used; },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material?.dispose(); texture?.dispose(); },
  };
}
