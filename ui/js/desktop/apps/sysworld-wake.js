// The race boat's wake: two world-anchored maps around the boat that the sea samples (sysworld-sea-shaders.js).
//
// createWake(renderer) -> {uniforms, setTier(tier), step(dt, state|null), clear(), dispose()}
//   uniforms (shared with the sea material):
//     swWakeMap       foam: red density, green freshness (ping-pong; diffuses and decays, nothing is advected)
//     swWakeHeight    this frame's waves: red crest, green trough (m), blue breaking foam on the bow waves
//     swWakeFrame     vec4: centre x, centre z (world), 1/size, mode (0 off, 1 maps, 2 the plain V of the low tier)
//     swWakeVee       strength of the plain V (0..1)
//     swWakeHull      vec4: boat origin x, z, forward unit vector x, z
//     swWakeHullY     vec3: boat origin height, pitch, roll
//     swWakeHullSize  vec2: half length, half beam of the water the hull keeps out (0 = no hull)
//     swWakeLamp      strength of the search light at the bow (0 = off); set by the scene from the boat
//     swWakeTower     vec3: the lighthouse's two opposite beams, axis x, z and strength (0 = off); set by the isles
//     swWakeTowerAt   vec3: its lamp
//
// Foam is stamped as capsules from the last to the present pose, so there is no gap at any speed or frame rate. The
// waves are redrawn every frame as a ribbon along the recorded track, so they bend with the turns that made them.
// The cost is fixed; nothing is drawn while the boat rests and no foam is left.
import * as THREE from 'three';

export const wakeSize = 320;
const TIERS = { medium: { foam: 512, height: 384 }, high: { foam: 1024, height: 640 }, ultra: { foam: 1024, height: 640 } };
const FEED = 1 / 30;            // the foam ages on its own fixed beat; half floats cannot hold smaller steps
const LINGER = 13;              // seconds after the last stamp until both maps are empty
const TRAIL = 96, TRAIL_AGE = 9, STAMPS = 16, JUMP = 8;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const FEED_VERTEX = 'varying vec2 vUv;void main(){vUv=position.xy*0.5+0.5;gl_Position=vec4(position.xy,0.0,1.0);}';
const FEED_FRAGMENT = `precision highp float;varying vec2 vUv;uniform sampler2D map;uniform vec2 shift,texel;uniform vec4 fade;
vec2 at(vec2 uv){vec2 in_=step(vec2(0.0),uv)*step(uv,vec2(1.0));return textureLod(map,uv,0.0).rg*(in_.x*in_.y);}
void main(){
  vec2 uv=vUv+shift;
  vec2 here=at(uv),round_=(at(uv+vec2(texel.x,0.0))+at(uv-vec2(texel.x,0.0))+at(uv+vec2(0.0,texel.y))+at(uv-vec2(0.0,texel.y)))*0.25;
  vec2 v=mix(here,round_,fade.w);
  gl_FragColor=vec4(max(v.x*fade.x-fade.z,0.0),v.y*fade.y,0.0,1.0);
}`;

// One capsule per emitter and frame. Inside it the foam is laid down in lanes along the way, which is what is left
// as streaks when the rest has dissolved.
const STAMP_VERTEX = `attribute vec4 seg,par;uniform vec4 frame;
varying vec2 vP;varying vec4 vSeg,vPar;
void main(){
  vec2 a=seg.xy,b=seg.zw,d=b-a;float len=length(d);vec2 u=len>1e-4?d/len:vec2(1.0,0.0),n=vec2(-u.y,u.x);
  float r=par.x*1.3;
  vec2 p=a+u*mix(-r,len+r,position.x*0.5+0.5)+n*(r*position.y);
  vP=p;vSeg=seg;vPar=par;
  gl_Position=vec4((p-frame.xy)*frame.z*2.0,0.0,1.0);
}`;
const STAMP_FRAGMENT = `precision highp float;varying vec2 vP;varying vec4 vSeg,vPar;
float hash(vec2 p){p=fract(p*vec2(0.1031,0.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 a=vSeg.xy,d=vSeg.zw-a;float len=length(d);vec2 u=len>1e-4?d/len:vec2(1.0,0.0);
  vec2 q=vP-a;float t=clamp(dot(q,u),0.0,len),lateral=dot(q,vec2(-u.y,u.x)),along=vPar.w+dot(q,u);
  float far=length(q-u*t);
  // the edge of the band is torn, not ruled
  float ragged=far/vPar.x+(noise(vec2(along*0.9,lateral*1.7))-0.5)*0.55;
  float mask=1.0-smoothstep(0.35,1.0,ragged);
  float lane=noise(vec2(lateral*2.3+noise(vec2(along*0.11,3.0))*1.4,along*0.13))*0.65+noise(vec2(lateral*5.1,along*0.37))*0.35;
  float clot=noise(vP*0.75)*0.6+noise(vP*1.9)*0.4;
  float density=vPar.y*mask*clamp(1.5*lane+0.85*clot-0.2,0.0,1.25);
  gl_FragColor=vec4(density,vPar.z*mask,0.0,0.0);
}`;

// The waves: a ribbon along the track of the bow. wave = metres to the side, age (s), speed (m/s), distance along.
const RIBBON_VERTEX = `attribute vec2 place;attribute vec4 wave;uniform vec4 frame;varying vec4 vWave;
void main(){vWave=wave;gl_Position=vec4((place-frame.xy)*frame.z*2.0,0.0,1.0);}`;
const RIBBON_FRAGMENT = `precision highp float;varying vec4 vWave;uniform float texel;
float sq(float v){return v*v;}
void main(){
  float side=abs(vWave.x),age=max(vWave.y,0.0),U=vWave.z,s=vWave.w;
  // metres astern of the bow that made this piece of water
  float d=vWave.y<0.0?vWave.y*U:U*age;
  float power=smoothstep(2.0,10.0,U)*(1.0-0.3*smoothstep(17.0,30.0,U));
  float fade=exp(-age/3.4)*(1.0-smoothstep(6.5,8.8,age));
  float lead=smoothstep(-1.4,0.9,d);
  float spread=0.35+0.355*max(d,0.0);
  // never narrower than the map can hold: the coarser map of the medium tier broke the crests into beads
  float width=max(0.45+min(0.04*spread,1.3),texel*1.25);
  float amp=0.46*power*fade*lead/sqrt(1.0+spread*0.11);
  // the diverging bow wave: a crisp crest with its trough behind
  float h=amp*(exp(-sq((side-spread)/width))-0.55*exp(-sq((side-spread+1.9*width)/(width*1.15))));
  // feathered wavelets inside the wedge
  float inside=side/spread;
  float feather=smoothstep(0.22,0.5,inside)*(1.0-smoothstep(0.66,0.9,inside))*smoothstep(3.0,8.0,spread);
  h+=amp*0.34*feather*sin((s*0.57+side*0.82)*1.75);
  // behind the transom the water lies hollow and then stands up again (the rooster's root)
  float stern=smoothstep(3.0,12.0,U)*exp(-age/2.4);
  h+=stern*(-0.2*exp(-sq(vWave.x/1.35))*exp(-sq((d-9.3)/2.3))
    +0.28*exp(-sq(vWave.x/0.95))*exp(-sq((d-14.0-0.22*U)/3.4))
    -0.09*exp(-sq(vWave.x/1.6))*exp(-sq((d-24.0-0.5*U)/5.0)));
  // the crest breaks white close to the hull
  float breaking=smoothstep(6.0,19.0,U)*exp(-age/0.6)*(1.0-smoothstep(0.9,1.6,age))*lead*exp(-sq((side-spread-0.15)/(max(width*0.55,texel*0.9))));
  // a real crest spills in patches, not as a ruled line
  breaking*=clamp(0.78+0.38*sin(s*1.9+side*0.9)*sin(s*0.67-side*0.4)+0.2*sin(s*4.3),0.0,1.0);
  gl_FragColor=vec4(max(h,0.0),max(-h,0.0),breaking,0.0);
}`;

function target(size) {
  return new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
}

export function createWake(renderer) {
  const uniforms = {
    swWakeMap: { value: null }, swWakeHeight: { value: null },
    swWakeFrame: { value: new THREE.Vector4(0, 0, 1 / wakeSize, 0) }, swWakeVee: { value: 0 },
    swWakeHull: { value: new THREE.Vector4(0, 0, 1, 0) }, swWakeHullY: { value: new THREE.Vector3() },
    swWakeHullSize: { value: new THREE.Vector2() }, swWakeLamp: { value: 0 },
    swWakeTower: { value: new THREE.Vector3(1, 0, 0) }, swWakeTowerAt: { value: new THREE.Vector3() },
  };
  let tier = 'high', gpu = null;
  let clock = 0, fed = 0, stamped = -Infinity, awake = false, along = 0;
  let lastX = NaN, lastZ = NaN, offX = 0, offZ = 0;

  // The recorded track of the bow, a ring of TRAIL places: x, z, forward x, forward z, born, speed, distance.
  const trail = new Float64Array(TRAIL * 7);
  let head = 0, count = 0, recorded = -Infinity;
  // Where each foam emitter sits on the hull (a along, s to starboard) and where it was in the last frame.
  const emitters = [
    { a: -4.75, s: 0, r: .95, x: 0, z: 0, on: false },     // propeller wash
    { a: -2.6, s: -1.15, r: .5, x: 0, z: 0, on: false },   // port chine
    { a: -2.6, s: 1.15, r: .5, x: 0, z: 0, on: false },    // starboard chine
    { a: 1.4, s: -.98, r: .38, x: 0, z: 0, on: false },    // port forefoot
    { a: 1.4, s: .98, r: .38, x: 0, z: 0, on: false },     // starboard forefoot
  ];
  const stampSeg = new Float32Array(STAMPS * 4), stampPar = new Float32Array(STAMPS * 4);
  let stamps = 0;

  // ---- GPU side, built when first needed ----
  function build() {
    const sizes = TIERS[tier];
    if (!sizes || !renderer) return null;
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const plain = { depthTest: false, depthWrite: false };
    const feedPass = new THREE.ShaderMaterial({ name: 'sysworld-wake-feed', ...plain, vertexShader: FEED_VERTEX, fragmentShader: FEED_FRAGMENT,
      uniforms: { map: { value: null }, shift: { value: new THREE.Vector2() }, texel: { value: new THREE.Vector2(1 / sizes.foam, 1 / sizes.foam) }, fade: { value: new THREE.Vector4() } } });
    const max = { blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, side: THREE.DoubleSide };
    const frame = { value: uniforms.swWakeFrame.value };
    const stamp = new THREE.ShaderMaterial({ name: 'sysworld-wake-foam', ...plain, ...max, vertexShader: STAMP_VERTEX, fragmentShader: STAMP_FRAGMENT, uniforms: { frame } });
    const waves = new THREE.ShaderMaterial({ name: 'sysworld-wake-waves', ...plain, ...max, vertexShader: RIBBON_VERTEX, fragmentShader: RIBBON_FRAGMENT, uniforms: { frame, texel: { value: wakeSize / sizes.height } } });

    const capsules = new THREE.InstancedBufferGeometry();
    capsules.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    capsules.setIndex([0, 1, 2, 0, 2, 3]);
    const seg = new THREE.InstancedBufferAttribute(stampSeg, 4), par = new THREE.InstancedBufferAttribute(stampPar, 4);
    seg.setUsage(THREE.DynamicDrawUsage); par.setUsage(THREE.DynamicDrawUsage);
    capsules.setAttribute('seg', seg); capsules.setAttribute('par', par);

    // two vertices per place: the recorded ones, the bow now and a short cap ahead of it
    const places = TRAIL + 2;
    const strip = new THREE.BufferGeometry();
    const place = new THREE.BufferAttribute(new Float32Array(places * 4), 2), wave = new THREE.BufferAttribute(new Float32Array(places * 8), 4);
    place.setUsage(THREE.DynamicDrawUsage); wave.setUsage(THREE.DynamicDrawUsage);
    strip.setAttribute('place', place); strip.setAttribute('wave', wave);
    const index = new Uint16Array((places - 1) * 6);
    for (let i = 0; i < places - 1; i++) { const v = i * 2; index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6); }
    strip.setIndex(new THREE.BufferAttribute(index, 1));

    const scene = (geometry, material) => {
      const mesh = new THREE.Mesh(geometry, material), s = new THREE.Scene();
      mesh.frustumCulled = false; s.add(mesh);
      return s;
    };
    return {
      sizes, camera, triangle, capsules, strip, seg, par, place, wave, feedPass, stamp, waves,
      feedScene: scene(triangle, feedPass), stampScene: scene(capsules, stamp), waveScene: scene(strip, waves),
      foam: [target(sizes.foam), target(sizes.foam)], height: target(sizes.height), at: 0, black: new THREE.Color(0),
    };
  }

  function release() {
    if (!gpu) return;
    for (const t of gpu.foam) t.dispose();
    gpu.height.dispose(); gpu.triangle.dispose(); gpu.capsules.dispose(); gpu.strip.dispose();
    gpu.feedPass.dispose(); gpu.stamp.dispose(); gpu.waves.dispose();
    gpu = null;
    uniforms.swWakeMap.value = null; uniforms.swWakeHeight.value = null;
  }

  // Forgets the track and the foam (the maps are emptied when they are next used).
  function clear() {
    head = count = 0; recorded = -Infinity; stamped = -Infinity; awake = false; fed = 0; offX = offZ = 0;
    for (const e of emitters) e.on = false;
    uniforms.swWakeFrame.value.w = 0; uniforms.swWakeVee.value = 0;
  }

  const saved = { color: new THREE.Color(), target: null, auto: true, alpha: 0 };
  function begin() {
    saved.target = renderer.getRenderTarget(); saved.auto = renderer.autoClear; saved.alpha = renderer.getClearAlpha();
    renderer.getClearColor(saved.color);
    renderer.autoClear = false; renderer.setClearColor(gpu.black, 0);
  }
  function end() {
    renderer.setRenderTarget(saved.target); renderer.autoClear = saved.auto; renderer.setClearColor(saved.color, saved.alpha);
  }

  const snap = v => { const texel = wakeSize / gpu.sizes.foam; return Math.round(v / texel) * texel; };

  // Ages the foam and moves the square by whole texels, so that nothing swims.
  function feed(dt, cx, cz) {
    const frame = uniforms.swWakeFrame.value, f = gpu.feedPass.uniforms;
    const from = gpu.foam[gpu.at], to = gpu.foam[1 - gpu.at];
    f.map.value = from.texture;
    f.shift.value.set((cx - frame.x) / wakeSize, (cz - frame.y) / wakeSize);
    // spreading is slower than the texels are small: the same metres on both map sizes
    f.fade.value.set(Math.exp(-dt / 4.6), Math.exp(-dt / 1.5), dt * .011, Math.min(.5, dt * (gpu.sizes.foam > 512 ? 1.2 : .4)));
    renderer.setRenderTarget(to); renderer.render(gpu.feedScene, gpu.camera);
    gpu.at = 1 - gpu.at;
    uniforms.swWakeMap.value = to.texture;
    frame.x = cx; frame.y = cz;
  }

  function record(x, z, fx, fz, speed) {
    const i = head * 7;
    trail[i] = x; trail[i + 1] = z; trail[i + 2] = fx; trail[i + 3] = fz; trail[i + 4] = clock; trail[i + 5] = speed; trail[i + 6] = along;
    head = (head + 1) % TRAIL; count = Math.min(TRAIL, count + 1); recorded = clock;
  }

  // Writes one pair of ribbon vertices; `turn` is the curvature there (rad/m, > 0 = the bow swings to port).
  function pair(n, x, z, fx, fz, age, speed, dist, turn) {
    const place = gpu.place.array, wave = gpu.wave.array;
    const spread = .35 + .355 * speed * Math.max(age, 0);
    const half = Math.max(5, spread + 2 + Math.min(.135 * spread, 4.5));
    // the inner side of a tight turn must not fold over itself
    const most = Math.abs(turn) > 1e-4 ? .92 / Math.abs(turn) : Infinity;
    const port = Math.min(half, turn > 0 ? most : Infinity), starboard = Math.min(half, turn < 0 ? most : Infinity);
    const sx = -fz, sz = fx;   // to starboard
    place[n * 4] = x - sx * port; place[n * 4 + 1] = z - sz * port;
    place[n * 4 + 2] = x + sx * starboard; place[n * 4 + 3] = z + sz * starboard;
    wave[n * 8] = -port; wave[n * 8 + 4] = starboard;
    for (let k = 0; k < 8; k += 4) { wave[n * 8 + k + 1] = age; wave[n * 8 + k + 2] = speed; wave[n * 8 + k + 3] = dist; }
  }

  // Redraws the height map from the track; `speed` is that of the bow now (0 = it makes no wave).
  function redraw(bowX, bowZ, fx, fz, speed) {
    // a little water ahead of the bow, where the wave starts (negative age)
    const lead = speed > .5 ? 1.6 / speed : 0;
    pair(0, bowX + fx * 1.6, bowZ + fz * 1.6, fx, fz, -lead, speed, along + 1.6, 0);
    pair(1, bowX, bowZ, fx, fz, 0, speed, along, 0);
    let n = 2, px = fx, pz = fz, pd = along;
    for (let k = 0; k < count; k++) {
      const i = ((head - 1 - k + TRAIL) % TRAIL) * 7;
      const age = clock - trail[i + 4];
      if (age > TRAIL_AGE) break;
      const dist = trail[i + 6], tx = trail[i + 2], tz = trail[i + 3], run = Math.max(.3, pd - dist);
      // older heading to newer one: the cross product says which way the bow swung
      const turn = Math.asin(clamp(tz * px - tx * pz, -1, 1)) / run;
      pair(n++, trail[i], trail[i + 1], tx, tz, age, trail[i + 5], dist, turn);
      px = tx; pz = tz; pd = dist;
    }
    gpu.strip.setDrawRange(0, (n - 1) * 6);
    gpu.place.needsUpdate = true; gpu.wave.needsUpdate = true;
    renderer.setRenderTarget(gpu.height); renderer.clear(true, false, false);
    renderer.render(gpu.waveScene, gpu.camera);
    uniforms.swWakeHeight.value = gpu.height.texture;
  }

  function stampAt(ax, az, bx, bz, radius, density, fresh) {
    if (stamps >= STAMPS) return;
    const i = stamps++ * 4;
    stampSeg[i] = ax; stampSeg[i + 1] = az; stampSeg[i + 2] = bx; stampSeg[i + 3] = bz;
    stampPar[i] = radius; stampPar[i + 1] = density; stampPar[i + 2] = fresh; stampPar[i + 3] = along;
  }

  // What the hull lays down between the last and this pose.
  function lay(state, fx, fz, speed) {
    stamps = 0;
    const under = state.airborne;
    const run = smooth(1.5, 9, speed), churn = Math.abs(state.thrust);
    for (let n = 0; n < emitters.length; n++) {
      const e = emitters[n];
      const x = state.x + fx * e.a - fz * e.s, z = state.z + fz * e.a + fx * e.s;
      let density = 0, radius = e.r, fresh = 0;
      if (!under) {
        if (n === 0) {
          density = clamp(state.wash.stern * smooth(.3, 5, speed) + churn * .55, 0, 1);
          fresh = density; radius = e.r * (.6 + .45 * smooth(2, 16, speed) + .25 * churn);
        } else if (n < 3) {
          density = (n === 1 ? state.wash.left : state.wash.right) * .95;
          fresh = density * .7; radius = e.r * (.75 + .5 * run);
        } else {
          density = smooth(5, 15, speed) * .6; fresh = density * .8;
        }
      } else if (n === 0) {
        // the screws are out of the water, but the rooster they threw is still coming down: no hard gap in the streak
        density = smooth(5, 15, speed) * .45; fresh = density * .5; radius = e.r * 1.3;
      }
      if (density > .02) {
        const joined = e.on && Math.abs(x - e.x) + Math.abs(z - e.z) < JUMP * 1.5;
        stampAt(joined ? e.x : x, joined ? e.z : z, x, z, radius, density, fresh);
      }
      e.x = x; e.z = z; e.on = !under || n === 0;
    }
    if (state.slam > 0) {
      // the hull slaps down: white shoots out along both sides, in torn tongues and not as one round patch
      const s = state.slam;
      for (let side = -1; side <= 1; side += 2) for (let k = 0; k < 3; k++) {
        const at = 1.8 - k * 2.1, out = 1.2, far = 2 + (1.2 + .5 * k) * s;
        const x = state.x + fx * at - fz * side * out, z = state.z + fz * at + fx * side * out;
        stampAt(x, z, state.x + fx * (at - 1.4 - k * .4) - fz * side * far, state.z + fz * (at - 1.4 - k * .4) + fx * side * far, .45 + .4 * s, .3 + .45 * s, .45 + .4 * s);
      }
    }
    if (!stamps) return;
    gpu.capsules.instanceCount = stamps;
    gpu.seg.needsUpdate = true; gpu.par.needsUpdate = true;
    renderer.setRenderTarget(gpu.foam[gpu.at]);
    renderer.render(gpu.stampScene, gpu.camera);
    stamped = clock;
  }

  function hull(state) {
    uniforms.swWakeHull.value.set(state.x, state.z, Math.cos(state.heading), -Math.sin(state.heading));
    uniforms.swWakeHullY.value.set(state.y, state.pitch, state.roll);
    uniforms.swWakeHullSize.value.set(4.45, 1.3);
  }

  function step(dt, state) {
    if (!state) { uniforms.swWakeHullSize.value.set(0, 0); if (awake || uniforms.swWakeVee.value) clear(); return; }
    hull(state);
    // no time passes (reduced motion): the water keeps the hull out and shows nothing that would have to move
    if (!(dt > 0)) { if (awake || uniforms.swWakeVee.value) clear(); return; }
    clock += dt;
    const fx = Math.cos(state.heading), fz = -Math.sin(state.heading);
    const speed = Math.hypot(state.vx, state.vz);
    const jumped = Math.abs(state.x - lastX) + Math.abs(state.z - lastZ) > JUMP;
    lastX = state.x; lastZ = state.z;
    if (jumped) clear();   // put somewhere else: the old water belongs to another place
    const busy = !state.moored && (speed > .7 || Math.abs(state.thrust) > .08 || state.slam > 0);

    if (tier === 'low') {
      const want = busy ? smooth(1.5, 12, speed) : 0, was = uniforms.swWakeVee.value;
      const vee = was + (want - was) * (1 - Math.exp(-dt / (want > was ? .8 : 1.8)));
      uniforms.swWakeVee.value = vee < .005 ? 0 : vee;
      uniforms.swWakeFrame.value.w = uniforms.swWakeVee.value ? 2 : 0;
      return;
    }
    if (!busy && (!awake || clock - stamped > LINGER)) { if (awake) clear(); return; }
    if (!gpu && !(gpu = build())) return;

    // the square trails behind: about 40 m of it lie ahead of a boat at full speed
    const lead = Math.min(118, speed * 3.9), ease = 1 - Math.exp(-dt / 1.6);
    offX += (fx * lead - offX) * ease; offZ += (fz * lead - offZ) * ease;
    const frame = uniforms.swWakeFrame.value;
    begin();
    if (!awake) {
      awake = true; fed = 0; stamped = clock;
      frame.x = snap(state.x); frame.y = snap(state.z);
      for (const t of gpu.foam) { renderer.setRenderTarget(t); renderer.clear(true, false, false); }
      uniforms.swWakeMap.value = gpu.foam[gpu.at].texture;
    }
    fed += dt;
    if (fed >= FEED) { feed(Math.min(fed, .25), snap(state.x - offX), snap(state.z - offZ)); fed = 0; }

    along = (along + speed * dt) % 100000;
    const bowX = state.x + fx * 3.3, bowZ = state.z + fz * 3.3;
    if (busy && !state.airborne) {
      const last = ((head - 1 + TRAIL) % TRAIL) * 7;
      const gone = count ? Math.hypot(bowX - trail[last], bowZ - trail[last + 1]) : Infinity;
      if (clock - recorded > .1 && gone > 1.1) record(bowX, bowZ, fx, fz, speed);
    }
    if (busy) lay(state, fx, fz, speed);
    else for (const e of emitters) e.on = false;
    redraw(bowX, bowZ, fx, fz, busy && !state.airborne ? speed : 0);
    frame.w = 1;
    end();
  }

  return {
    uniforms,
    setTier(next) {
      const t = next === 'low' || next in TIERS ? next : 'high';
      if (t === tier) return;
      release(); tier = t; clear();
    },
    step,
    clear,
    dispose() { release(); clear(); },
  };
}
