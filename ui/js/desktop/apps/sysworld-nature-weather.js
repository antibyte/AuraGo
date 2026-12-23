// What the weather adds to the air: rain streaks falling in the wind around the camera, splash rings on ground and
// water, and soft distant lightning. World space, metres, seconds.
import * as THREE from 'three';

const TIERS = { low: { drops: 2500, rings: 160 }, medium: { drops: 5000, rings: 500 }, high: { drops: 9000, rings: 1100 }, ultra: { drops: 13000, rings: 1600 } };
const BOX = 46, FALL = 11, LIFE = .55, REACH = 34;

const STREAK_VERTEX = /* glsl */`
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uVelocity;
varying float vAlpha;
varying vec2 vAt;
void main(){
  vec3 box = vec3(${BOX.toFixed(1)});
  float speed = 0.82 + 0.36 * aSeed.w;
  vec3 centre = cameraPosition + vec3(0.0, 4.0, 0.0);
  vec3 p = centre + mod(aSeed.xyz * box + uVelocity * speed * uTime - centre, box) - box * 0.5;
  vec3 along = normalize(uVelocity);
  float len = 0.35 + 0.45 * aSeed.w;
  vec3 to = cameraPosition - p;
  float dist = length(to);
  vec3 side = normalize(cross(along, to));
  // at least a pixel wide; thinner drops fade instead of shimmering
  float wide = max(0.007, dist * 0.0017);
  p += side * position.x * wide + along * position.y * len;
  vAlpha = smoothstep(2.0, 8.0, dist) * (1.0 - smoothstep(14.0, 23.0, dist)) * min(1.0, 0.009 / wide + 0.35) * smoothstep(0.0, 0.6, p.y);
  vAt = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const STREAK_FRAGMENT = /* glsl */`
uniform vec3 uColour;
uniform float uAmount;
varying float vAlpha;
varying vec2 vAt;
void main(){
  float a = vAlpha * uAmount * (1.0 - abs(vAt.x * 2.0)) * smoothstep(0.0, 0.35, 0.5 - abs(vAt.y)) * 0.5;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColour, a);
}`;

const RING_VERTEX = /* glsl */`
attribute vec4 aRing;    // position, time of birth
uniform float uTime;
varying vec2 vAt;
varying float vAge;
void main(){
  vAge = clamp((uTime - aRing.w) / ${LIFE.toFixed(2)}, 0.0, 1.0);
  float r = (0.012 + 0.07 * sqrt(vAge)) * (0.5 + 0.8 * fract(aRing.w * 91.7));   // drops of every size
  vAt = position.xz;
  vec3 p = aRing.xyz + vec3(position.x * r, 0.0, position.z * r);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RING_FRAGMENT = /* glsl */`
uniform vec3 uColour;
uniform float uAmount;
varying vec2 vAt;
varying float vAge;
void main(){
  float d = length(vAt);
  float a = smoothstep(0.55, 0.8, d) * (1.0 - smoothstep(0.85, 1.0, d)) * (1.0 - vAge) * (1.0 - vAge) * uAmount * 0.75;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColour, a);
}`;

export function createRain({ quality = 'high', ground, seaHeight, reduced = false, onThunder = null }) {
  const tier = TIERS[quality] || TIERS.high;
  let seed = 317;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
  const group = new THREE.Group();
  group.name = 'sysworld-rain';
  group.userData.world = true;
  group.visible = false;
  const uniforms = { uTime: { value: 7 }, uVelocity: { value: new THREE.Vector3(1.5, -FALL, .8) }, uColour: { value: new THREE.Color() }, uAmount: { value: 0 } };
  const look = { transparent: true, depthWrite: false, uniforms, defines: { SW_WORLD: '' } };

  const streaks = new THREE.InstancedBufferGeometry();
  streaks.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  streaks.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(tier.drops * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = random();
  streaks.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  streaks.instanceCount = tier.drops;
  const streakMaterial = new THREE.ShaderMaterial({ ...look, vertexShader: STREAK_VERTEX, fragmentShader: STREAK_FRAGMENT, side: THREE.DoubleSide });

  const rings = new THREE.InstancedBufferGeometry();
  rings.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  rings.setIndex([0, 2, 1, 0, 3, 2]);
  const places = new Float32Array(tier.rings * 4).fill(-100);
  const ringData = new THREE.InstancedBufferAttribute(places, 4);
  ringData.setUsage(THREE.DynamicDrawUsage);
  rings.setAttribute('aRing', ringData);
  rings.instanceCount = tier.rings;
  const ringMaterial = new THREE.ShaderMaterial({ ...look, vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT });

  for (const [geometry, material] of [[streaks, streakMaterial], [rings, ringMaterial]]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1002;     // after the sea and the sky
    mesh.userData.world = true;
    group.add(mesh);
  }

  const eye = new THREE.Vector3(), forward = new THREE.Vector3();
  let next = 0, owed = 0, floor = ground;
  let nextStrike = 7, strike = -1, strikes = 0, flash = 0;

  // New rings in the ground the camera looks at, spread over one lifetime. A walker gets them close and dense; from
  // higher up they cover more ground.
  function splash(dt, time, camera) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(forward);
    const height = Math.max(0, eye.y - Math.max(0, floor(eye.x, eye.z))), reach = Math.min(REACH, Math.max(11, height * 4));
    const flat = Math.hypot(forward.x, forward.z) || 1, ahead = Math.min(REACH * .8, Math.max(reach * .75, height * .9));
    const cx = eye.x + forward.x / flat * ahead, cz = eye.z + forward.z / flat * ahead;
    owed = Math.min(tier.rings, owed + dt * tier.rings / LIFE);
    let changed = false;
    for (; owed >= 1; owed--) {
      const a = random() * Math.PI * 2, r = Math.sqrt(random()) * reach;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const solid = floor(x, z), y = solid > .05 ? solid : seaHeight(x, z, time);
      const k = next * 4;
      places[k] = x; places[k + 1] = y + .035; places[k + 2] = z; places[k + 3] = time - random() * dt;
      next = (next + 1) % tier.rings;
      changed = true;
    }
    if (changed) ringData.needsUpdate = true;
  }

  // Soft, brief lightning (never a strobe) with a distance-derived thunder delay.
  function lightning(dt, raining, dark) {
    if (!raining || reduced) { strike = -1; flash = 0; return; }
    nextStrike -= dt;
    if (strike < 0 && nextStrike <= 0) { strike = 0; strikes++; nextStrike = 9 + random() * 16; onThunder?.(.6 + random() * 3.2); }
    if (strike < 0) return;
    strike += dt;
    flash = strike < .09 ? 1 : strike < .16 ? .25 : strike < .24 ? .75 : Math.max(0, 1 - (strike - .24) / .35) * .5;
    flash *= .14 + .86 * dark;   // by day it is hardly more than a flicker in the clouds
    if (strike > .6) { strike = -1; flash = 0; }
  }

  return {
    group,
    get flash() { return flash; },
    setFloor(fn) { floor = fn || ground; },
    setReduced(value) { reduced = !!value; },
    // amount 0..1 from the look, wind in m/s, colour of the sky the drops are lit by
    update(dt, camera, { amount, wind, horizon, dark = 1, indoor = false }) {
      const on = amount > .02 && !indoor;
      group.visible = on;
      lightning(dt, on && amount > .6, dark);
      if (!on) return;
      uniforms.uAmount.value = amount;
      uniforms.uColour.value.setRGB(horizon[0] * 1.5 + flash, horizon[1] * 1.5 + flash, horizon[2] * 1.6 + flash * 1.1);
      uniforms.uVelocity.value.set(wind.x * .8, -FALL, wind.z * .8);
      if (reduced) { if (places[3] < 0) splash(LIFE, uniforms.uTime.value, camera); return; }
      uniforms.uTime.value += dt;
      splash(dt, uniforms.uTime.value, camera);
    },
    stats: () => ({ drops: tier.drops, rings: tier.rings, visible: group.visible, strikes }),
    dispose() {
      group.removeFromParent();
      streaks.dispose(); rings.dispose(); streakMaterial.dispose(); ringMaterial.dispose();
    },
  };
}
