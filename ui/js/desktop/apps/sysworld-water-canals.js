// The two canals: level pools with their current, the cascade over every weir, the mouth into the harbour and the
// petals that drift down them. Plan geometry is mapped to the island here; heights are world heights.
import * as THREE from 'three';
import { LINES, HALF, DEPTH, DECKS, ARCH, NORTH, SOUTH, pools } from './sysworld-waterways.js';
import { toWorld, landAngle, landScale } from './sysworld-land.js';
import { random } from './sysworld-water-textures.js';

const G = 9.81, ACROSS = 14, REACH = HALF + .04;
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function deckShade(z) {
  let shade = 0;
  for (const d of DECKS) shade = Math.max(shade, smooth(d.from - .7, d.from + 1.6, z) * (1 - smooth(d.to - 1.6, d.to + .7, z)));
  return Math.max(shade, .45 * (1 - smooth(ARCH.half * .5, ARCH.half * 1.6, Math.abs(z - ARCH.z))));
}

// Current in plan m/s: slow in the still pools, quick before every lip.
function speedAt(list, z) {
  let i = list.findIndex(p => z <= p.to);
  if (i < 0) i = list.length - 1;
  const p = list[i];
  let v = p.reach === 'terrace' ? .22 : .5;
  if (p.drop > .05) v += 1.35 * Math.exp(-(p.to - z) / 1.5) * Math.min(1, p.drop);
  const above = list[i - 1];
  if (above && above.drop > .05) v += .7 * Math.exp(-(z - p.from) / 1.2) * Math.min(1, above.drop);
  return v;
}

function reachSurface(surface, line, list) {
  const at = { x: 0, z: 0 };
  list.forEach((p, i) => {
    const upper = list[i - 1]?.drop || 0;
    const steps = Math.ceil((p.to - p.from) / .45), first = surface.count;
    for (let r = 0; r <= steps; r++) {
      const z = p.from + (p.to - p.from) * r / steps;
      const v = speedAt(list, z), shade = deckShade(z), since = z - p.from;
      for (let c = 0; c <= ACROSS; c++) {
        const side = c / ACROSS * 2 - 1, x = line + side * REACH;
        toWorld(x, z, at);
        const a = landAngle(x, z), s = landScale(x, z);
        // foam boils under the weir above, is torn off downstream and leaves a thread along the walls
        let foam = 0;
        if (upper > .05) foam = Math.min(1, upper) * (Math.exp(-((Math.max(0, since - .55) / 1.05) ** 2)) + .34 * Math.exp(-since / 2.6));
        if (p.drop > .05) foam = Math.max(foam, .16 * Math.exp(-(p.to - z) / .35));
        foam += .14 * smooth(.82, 1, Math.abs(side)) * v;
        const push = v * s * (1 - .45 * side * side);
        surface.vertex({
          position: [at.x, p.level, at.z], aFlow: [-Math.sin(a) * push, Math.cos(a) * push],
          aData: [DEPTH, clamp01(foam), shade, 1], aCoord: [side * HALF, z], aKind: 0,
        });
      }
    }
    surface.grid(first, steps + 1, ACROSS + 1);
  });
}

// A short fall over a weir: flat glassy run-up, the bend over the crest, the flight down to `bottom`.
function cascade(sheets, line, z, level, bottom, half, seed, lipRun = .55, speed = 1.15) {
  const columns = 20, time = Math.sqrt(2 * Math.max(.05, level - bottom) / G) + .03, at = { x: 0, z: 0 };
  const rows = [];
  for (let k = 4; k >= 1; k--) rows.push({ tau: -lipRun * k / 4 / speed, z: z - lipRun * k / 4, y: level + .008 });
  for (let i = 0; i <= 12; i++) {
    const tau = time * i / 12;
    rows.push({ tau, z: z + speed * tau * .8, y: Math.max(bottom - .03, level + .012 - G / 2 * tau * tau) });
  }
  const first = sheets.count, angle = landAngle(line, z);
  rows.forEach((row, r) => {
    for (let c = 0; c <= columns; c++) {
      const across = (c / columns * 2 - 1) * half;
      const wobble = row.tau > 0 ? Math.sin(across * 3.7 + seed) * .06 * Math.min(1, row.tau * 3) : 0;
      toWorld(line + across, row.z + wobble, at);
      const next = rows[Math.min(rows.length - 1, r + 1)], prev = rows[Math.max(0, r - 1)];
      const ty = next.y - prev.y, tz = next.z - prev.z, n = Math.hypot(ty, tz) || 1;
      const ny = tz / n, nz = -ty / n;
      sheets.vertex({ position: [at.x, row.y, at.z], aOut: [-Math.sin(angle) * nz, ny, Math.cos(angle) * nz], aSheet: [across, row.tau * 1.0, half, seed], aKind: [3, 1] });
    }
  });
  sheets.grid(first, rows.length, columns + 1);
  return { time, speed };
}

function foamSpray(drops, rand, line, z, bottom, drop, count) {
  const at = { x: 0, z: 0 }, a = landAngle(line, z), fx = -Math.sin(a), fz = Math.cos(a);
  for (let i = 0; i < count; i++) {
    toWorld(line + (rand() * 2 - 1) * HALF * .93, z + .32 + rand() * .35, at);
    const heap = i % 2 === 0, up = (.5 + rand() * 1.5) * Math.min(1.3, drop);
    drops.vertex({
      iOrigin: [at.x, bottom + .02, at.z],
      iVel: [fx * (.2 + rand() * .9) + (rand() - .5) * .5, heap ? up * .5 : up, fz * (.2 + rand() * .9) + (rand() - .5) * .5],
      iParam: [heap ? .5 + rand() * .5 : 2 * up / G + .05, rand(), heap ? (.09 + rand() * .14) * (bottom < .1 ? 2 : 1) : .016 + rand() * .025, heap ? 2 : 1],
      iEnv: [bottom, 1],
    });
  }
}

export function buildCanals({ surface, sheets, drops, mist }) {
  const rand = random(0x2b91);
  const impacts = [];
  for (const line of LINES) {
    const list = pools(line);
    reachSurface(surface, line, list);
    list.forEach((p, i) => {
      if (p.drop < .05) return;
      const mouth = i === list.length - 1;
      const bottom = mouth ? .05 : list[i + 1].level;
      cascade(sheets, line, p.to + (mouth ? .06 : 0), p.level, bottom, HALF * (mouth ? .93 : 1), line * .13 + i * .71, mouth ? .7 : .55, mouth ? 1.7 : 1.15);
      const at = toWorld(line, p.to + (mouth ? 1.1 : .5));
      impacts.push({ x: at.x, y: bottom, z: at.z, drop: p.drop });
      if (p.drop > .25) foamSpray(drops, rand, line, p.to, bottom, p.drop, mouth ? 110 : 38);
      if (!mouth) return;
      for (let k = 0; k < 14; k++) {
        const w = toWorld(line + (rand() * 2 - 1) * 2.4, p.to + .8 + rand());
        mist.vertex({ iOrigin: [w.x, .3, w.z], iVel: [(rand() - .5) * .3, .12 + rand() * .25, .3 + rand() * .4], iParam: [3 + rand() * 3, rand(), .9 + rand() * .9, .85], iEnv: [0, 1] });
      }
      // the foam that spreads on the harbour and fades into the sea
      const centre = toWorld(line, p.to + 1.3), rings = 10, spokes = 40, first = sheets.count;
      for (let r = 0; r <= rings; r++) {
        const radius = 6.5 * r / rings;
        for (let c = 0; c <= spokes; c++) {
          const a = c / spokes * Math.PI * 2;
          // the harbour side only: nothing spreads back through the quay wall
          const back = Math.min(radius * Math.sin(a), Infinity);
          const x = centre.x + Math.cos(a) * radius * .85, z = centre.z + Math.max(back, -1.15);
          sheets.vertex({ position: [x, .13, z], aOut: [0, 1, 0], aSheet: [radius, a, 6.5, line * .07], aKind: [4, 1] });
        }
      }
      sheets.grid(first, rings + 1, spokes + 1);
    });
  }
  return { impacts };
}

const PETAL_VERTEX = /* glsl */`
uniform float wDrift, wTime;
uniform vec4 wPools[SW_POOLS];  // from, to, level, drop
uniform float wPath[64];      // plan z after equal shares of the travel time
uniform float wTravel;
attribute vec4 iPetal;        // line x, phase, offset across, seed
attribute vec3 iTint;
varying vec3 vTint; varying vec2 vQ; varying vec3 vWorld; varying float vShade; varying vec3 vSkyUp;
void main(){
  float s = fract(wDrift / wTravel + iPetal.y) * 63.0;
  int k = int(s);
  float z = mix(wPath[k], wPath[min(k + 1, 63)], fract(s));
  float y = wPools[0].z, speedUp = 0.0, above = y;
  for (int i = 0; i < SW_POOLS; i++) {
    vec4 p = wPools[i];
    if (z >= p.x && z <= p.y) {
      y = p.z;
      if (i > 0 && wPools[i - 1].w > 0.05) {
        // over the lip: it rides the arc and ducks into the foam
        float t = (z - p.x) / 0.7;
        if (t < 1.0) { y = mix(wPools[i - 1].z, p.z, t * t) ; speedUp = 1.0 - t; }
        else y -= 0.05 * exp(-(z - p.x - 0.7) * 1.4) * step(1.0, t);
      }
      break;
    }
  }
  float seed = iPetal.w;
  float x = iPetal.x + clamp(iPetal.z + 0.35 * sin(z * 0.7 + seed * 6.0) + 0.2 * sin(wDrift * 0.4 + seed * 17.0), -2.82, 2.82);
  float spin = seed * 6.28 + wDrift * (0.3 + 0.8 * fract(seed * 7.0)) * (seed > 0.5 ? 1.0 : -1.0) + speedUp * 4.0;
  vec2 q = position.xy;
  float size = 0.055 + 0.045 * fract(seed * 13.0);
  vec3 local = vec3(cos(spin) * q.x - sin(spin) * q.y * 0.72, 0.0, sin(spin) * q.x + cos(spin) * q.y * 0.72) * size;
  local.y = q.x * q.x * size * 0.45 + 0.012 + speedUp * q.y * 0.08;
  vec3 world = landBend(vec3(x, 0.0, z), 0.0);
  world.y = y;
  world += local;
  vShade = 0.0;
  vTint = iTint; vQ = q; vWorld = world;
  vSkyUp = skyRadiance(vec3(0.0, 1.0, 0.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const PETAL_FRAGMENT = /* glsl */`
varying vec3 vTint; varying vec2 vQ; varying vec3 vWorld; varying float vShade; varying vec3 vSkyUp;
void main(){
  // a pointed petal with a notch and a darker throat
  float r = length(vec2(vQ.x * 1.05, vQ.y * (1.35 + 0.5 * vQ.x)));
  if (r > 0.95 || (vQ.x > 0.7 && abs(vQ.y) < (vQ.x - 0.7) * 0.6)) discard;
  vec3 ray = normalize(vWorld - cameraPosition);
  vec3 albedo = vTint * (0.7 + 0.5 * smoothstep(-0.9, 0.5, vQ.x)) * (1.0 - 0.2 * smoothstep(0.08, 0.0, abs(vQ.y)));
  vec3 color = albedo * (wSunLight * (0.27 * max(wSun.y, 0.25) + 0.1 * pow(max(dot(ray, wSun), 0.0), 4.0)) + vSkyUp * 0.9 + wHorizon * 0.12);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createPetals({ quality, uniforms, skyGlsl, landGlsl }) {
  const rand = random(0x9e11);
  const count = { low: 90, medium: 320, high: 620, ultra: 900 }[quality] ?? 620;
  const list = pools(LINES[0]);
  // time to reach every step of the canal, so petals linger in the still pools and race over the lips
  const times = [0], zs = [NORTH + .3];
  for (let z = NORTH + .55; z <= SOUTH - .1; z += .25) { times.push(times[times.length - 1] + .25 / speedAt(list, z)); zs.push(z); }
  const travel = times[times.length - 1];
  const path = new Array(64);
  for (let i = 0, k = 0; i < 64; i++) {
    const t = travel * i / 63;
    while (k < times.length - 2 && times[k + 1] < t) k++;
    path[i] = zs[k] + (zs[k + 1] - zs[k]) * clamp01((t - times[k]) / (times[k + 1] - times[k]));
  }
  const tints = [[.55, .035, .2], [.62, .05, .27], [.27, .13, .55], [.33, .19, .6], [.82, .72, .7], [.75, .2, .28]];
  const petal = new Float32Array(count * 4), tint = new Float32Array(count * 3);
  let cluster = 0, lane = 0;
  for (let i = 0; i < count; i++) {
    // they travel in loose rafts, as if shed by one tree
    if (i % 7 === 0) { cluster = rand(); lane = (rand() * 2 - 1) * 2.3; }
    const single = i % 3 === 0;
    petal.set([LINES[i & 1], single ? rand() : (cluster + rand() * .008) % 1, single ? (rand() * 2 - 1) * 2.7 : lane + (rand() - .5) * .9, rand()], i * 4);
    tint.set(tints[Math.floor(rand() * tints.length)], i * 3);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 0, -1, 0, 1, -1, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 1, 0, 0, 1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 3, 4, 7, 3, 7, 6, 4, 5, 8, 4, 8, 7]);
  geometry.setAttribute('iPetal', new THREE.InstancedBufferAttribute(petal, 4));
  geometry.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 3));
  geometry.instanceCount = count;
  const own = {
    wPools: { value: list.map(p => new THREE.Vector4(p.from, p.to, p.level, p.drop)) },
    wPath: { value: path }, wTravel: { value: travel },
  };
  const material = new THREE.ShaderMaterial({
    name: 'sysworld-water-petals', defines: { SW_WORLD: '', SW_POOLS: list.length }, uniforms: Object.assign({}, uniforms, own), side: THREE.DoubleSide,
    vertexShader: skyGlsl + landGlsl + PETAL_VERTEX, fragmentShader: 'uniform vec3 wSun, wSunLight, wHorizon;\n' + PETAL_FRAGMENT,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sysworld-water-petals';
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  mesh.userData.world = material.userData.world = true;
  return { mesh, count, travel };
}
