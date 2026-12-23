// Small life over the island city, all instanced and in world space: petals and leaves on the wind, butterflies
// over the beds by day, fireflies in the gardens at night, birds crossing the bay, steam over the foundry,
// and the lamps' halos that come on one after another at dusk. One draw each, no per-frame allocation.
import * as THREE from 'three';

const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const COUNTS = { low: .3, medium: .6, high: 1, ultra: 1.4 };
const FOG = { pars: '#include <fog_pars_vertex>', vertex: '#include <fog_vertex>' };

// A camera-facing or fluttering quad per instance. `body` sets p (world centre), s (size), side/up (quad axes),
// vCol and vA from `home` (vec4) and `seed` (vec4).
function swarm(name, count, home, body, fragment, { additive = false, seed = 1, extra = {} } = {}) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const random = rand(seed), homes = new Float32Array(count * 4), seeds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    homes.set(home(i, random), i * 4);
    seeds.set([random(), random(), random(), random()], i * 4);
  }
  geometry.setAttribute('home', new THREE.InstancedBufferAttribute(homes, 4));
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    name, transparent: true, depthWrite: false, side: THREE.DoubleSide, defines: { SW_WORLD: '' },
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { time: { value: 0 }, amount: { value: 0 }, sun: { value: new THREE.Vector3(1, 1, 1) }, ...extra },
    vertexShader: `attribute vec4 home, seed; uniform float time, amount; uniform vec3 sun;
      varying vec2 vUv; varying vec3 vCol; varying float vA, vS;
      void main(){
        vUv = position.xy * 2.0; vS = seed.z * 19.0; vec3 p = home.xyz; float s = .1; vA = amount; vCol = vec3(1.0);
        vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), top = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
        vec3 side = right, up = top;
        ${body}
        p += (side * position.x + up * position.y) * s;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 sun; uniform float time; varying vec2 vUv; varying vec3 vCol; varying float vA, vS;
      void main(){ vec3 c = vCol; float a = vA; ${fragment} if (a < .004) discard; gl_FragColor = vec4(c, a); }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sysworld-life-' + name;
  mesh.frustumCulled = false;
  mesh.userData.world = true;
  mesh.renderOrder = 3;
  return mesh;
}

// gardens, vents, lamps: arrays of THREE.Vector3 in world metres
export function createIslandLife({ scene, gardens, vents, lamps, quality = 'high', reduced = false }) {
  const scale = COUNTS[quality] ?? 1, n = c => Math.max(1, Math.round(c * scale));
  const group = new THREE.Group();
  group.name = 'sysworld-island-life';
  scene.add(group);
  const near = (list, spread, lift) => (i, random) => {
    const g = list[i % Math.max(1, list.length)] || new THREE.Vector3();
    return [g.x + (random() - .5) * spread, g.y + lift[0] + random() * (lift[1] - lift[0]), g.z + (random() - .5) * spread, random()];
  };
  // petals and leaves drift downwind and fall, then start again above their garden
  const petals = swarm('petals', n(520), near(gardens, 9, [1.5, 5]), `
      float t = fract(time * (.045 + seed.x * .03) + seed.y);
      p += vec3(t * 5.5 + sin(time * 1.3 + seed.z * 6.3) * .35, -t * (home.y > 0.0 ? 3.6 : 0.0), t * 2.2 + cos(time * 1.1 + seed.w * 6.3) * .35);
      float spin = time * (2.0 + seed.z * 3.0) + seed.w * 6.3;
      side = right * cos(spin) + top * sin(spin); up = (top * cos(spin) - right * sin(spin)) * (.35 + .65 * abs(sin(spin * .7)));
      s = .07 + seed.x * .05; vA = amount * smoothstep(0.0, .08, t) * (1.0 - smoothstep(.85, 1.0, t));
      vec3 tone = seed.z < .45 ? vec3(.36, .12, .62) : seed.z < .75 ? vec3(.75, .03, .22) : vec3(.20, .36, .05);
      vCol = tone * (sun * .35 + .12);`,
    'a *= 1.0 - smoothstep(.6, 1.0, length(vUv * vec2(1.0, 1.5)));', { seed: 11 });
  const butterflies = swarm('butterflies', n(90), near(gardens, 6, [.5, 1.6]), `
      float w = time * (.35 + seed.x * .3) + seed.y * 6.3;
      p += vec3(sin(w) * 1.4 + sin(w * 2.7) * .4, sin(w * 3.1) * .25, cos(w * .8 + seed.z * 6.3) * 1.4);
      float flap = sin(time * (15.0 + seed.w * 6.0) + seed.x * 6.3);
      vec3 ahead = normalize(vec3(cos(w) * 1.4, 0.0, -sin(w * .8 + seed.z * 6.3) * 1.1) + vec3(1e-3, 0.0, 0.0));
      vec3 wing = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
      side = wing * (.35 + .65 * abs(flap)) + vec3(0.0, flap * .55 * sign(position.x), 0.0); up = ahead;
      s = .16; vCol = (seed.z < .5 ? vec3(1.0, .55, .05) : seed.z < .8 ? vec3(.95, .93, .8) : vec3(.15, .42, 1.0)) * (sun * .35 + .2);`,
    'vec2 q = vec2(abs(vUv.x), vUv.y); float wing = min(length((q - vec2(.52, .28)) / vec2(.5, .55)), length((q - vec2(.36, -.42)) / vec2(.36, .42))); a *= 1.0 - smoothstep(.85, 1.0, wing); c *= mix(1.0, .2, smoothstep(.6, .95, wing));', { seed: 23 });
  const fireflies = swarm('fireflies', n(260), near(gardens, 8, [.3, 2.6]), `
      float w = time * (.12 + seed.x * .1) + seed.y * 6.3;
      p += vec3(sin(w * 1.7) * .9 + sin(w * 4.1) * .25, sin(w * 2.3) * .4, cos(w * 1.3) * .9);
      s = .16; vA = amount * pow(.5 + .5 * sin(time * (1.1 + seed.z) + seed.w * 6.3), 3.0);
      vCol = vec3(2.6, 2.3, .5);`,
    'float r = length(vUv); a *= exp(-r * r * 7.0);', { additive: true, seed: 37 });
  // two loose flocks circling out over the bay
  const birds = swarm('birds', n(34), (i, random) => [i % 2 ? -40 : 65, 26 + (i % 2) * 16 + random() * 5, i % 2 ? 150 : 185, random()], `
      float w = time * .055 + (seed.x - .5) * .28 + home.w * .1 + (home.x > 0.0 ? 0.0 : 3.1);
      float r = 62.0 + (seed.y - .5) * 22.0;
      p += vec3(cos(w) * r, sin(time * .4 + seed.z * 6.3) * 1.6, sin(w) * r * .55);
      vec3 ahead = normalize(vec3(-sin(w), 0.0, cos(w) * .55));
      float flap = sin(time * (5.0 + seed.w * 2.0) + seed.x * 40.0) * smoothstep(-.2, .5, sin(time * .5 + seed.z * 20.0));
      side = normalize(cross(ahead, vec3(0.0, 1.0, 0.0))) + vec3(0.0, flap * .7 * sign(position.x), 0.0); up = ahead * .42;
      s = 1.25; vCol = vec3(.85, .83, .8) * (sun * .3 + .08);`,
    'float x = abs(vUv.x); float y = vUv.y + x * x * .9 - .25; a *= (1.0 - smoothstep(.2, .34, abs(y) + x * .12)) * (1.0 - smoothstep(.85, 1.0, x)); c *= 1.0 - .7 * smoothstep(.7, .9, x);', { seed: 41 });
  // every puff turns its own way and has its own billows, so they melt into one plume
  const steam = swarm('steam', n(vents.length * 70), near(vents, .6, [0, .2]), `
      float t = fract(time * (.07 + seed.x * .025) + seed.y), turn = seed.w * 6.3 + time * (seed.x - .5) * .6;
      p += vec3(t * t * 4.6 + sin(time * .5 + seed.z * 6.3) * t * .9, t * 9.0, t * t * 1.8 + cos(time * .43 + seed.w * 6.3) * t * .9);
      side = right * cos(turn) + top * sin(turn); up = top * cos(turn) - right * sin(turn);
      s = 1.0 + t * 5.5; vA = amount * .42 * smoothstep(0.0, .1, t) * (1.0 - t) * (1.0 - t * .5);
      vCol = vec3(.9, .87, .82) * (sun * .22 + .2);`,
    `vec2 q = vUv * 1.9 + vS; q += .6 * sin(q.yx * 1.7 + time * .2);
      float billow = sin(q.x * 2.1 + sin(q.y * 1.7)) * sin(q.y * 2.3 + sin(q.x * 1.3)), r = length(vUv);
      a *= (1.0 - smoothstep(.1, .95, r + billow * .3)) * (1.0 - smoothstep(.65, 1.0, r));`, { seed: 53 });
  const glow = swarm('lamp-halos', Math.max(1, lamps.length), i => {
    const l = lamps[i] || new THREE.Vector3();
    return [l.x, l.y, l.z, ((i * .618034) % 1)];
  }, `
      float on = smoothstep(home.w * .85, home.w * .85 + .06, amount);
      s = .75; vA = on * .4; vCol = vec3(1.5, .95, .42);
      vec3 toEye = normalize(cameraPosition - p); p += toEye * .45;`,
    'float r = length(vUv); a *= exp(-r * r * 11.0) * (1.0 - smoothstep(.7, 1.0, r));', { additive: true, seed: 61 });
  const all = [petals, butterflies, fireflies, birds, steam, glow];
  group.add(...all);

  let lampTarget = 0, lampLevel = 0, clock = 7;
  const set = (mesh, value) => { mesh.material.uniforms.amount.value = value; mesh.visible = value > .001; };
  return {
    group,
    setPhase(p) {
      const night = p.stars > .5 ? 1 : 0, day = p.lamps < .3 ? 1 : 0;
      set(petals, night ? 0 : .95); set(butterflies, day ? 1 : 0); set(fireflies, night); set(birds, night ? 0 : 1); set(steam, 1);
      lampTarget = p.lamps > .25 ? 1 : 0;
      for (const m of all) m.material.uniforms.sun.value.fromArray(p.sunColor).multiplyScalar(p.sunPower);
    },
    // jumps the lamps to their state (still pictures)
    settle() { lampLevel = lampTarget; set(glow, lampLevel); },
    update(dt) {
      if (!reduced) clock += dt;
      // eight seconds from the first lamp to the last
      lampLevel = reduced ? lampTarget : lampLevel + Math.sign(lampTarget - lampLevel) * Math.min(Math.abs(lampTarget - lampLevel), dt / 8);
      set(glow, lampLevel);
      for (const m of all) m.material.uniforms.time.value = clock;
    },
    dispose() {
      for (const m of all) { m.geometry.dispose(); m.material.dispose(); }
      group.removeFromParent();
    },
  };
}
