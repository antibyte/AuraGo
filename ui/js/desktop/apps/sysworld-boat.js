// The race boat in the picture: the model and everything on it that moves or shines (wheel, throttle, outdrive and
// screws, pennant, lamps, search light, instrument needles), its shadow on the water and a robot at the wheel.
//
// createBoat({group, load}) -> {start(), setTier(tier), update(dt, state, view, mode), dispose()}
//   load(id, lod) resolves a world-space kit copy. start() is called after the first picture. The level of detail is
//   the tier's (high and ultra 0, medium 1, low 2) while riding or within 60 m, coarser further away. state: the voyage
//   state with the visit's {engine, aboard, calm, tick}, or null; view: the picture camera; mode: 'chase' | 'helm'.
import * as THREE from 'three';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TIER_LEVEL = { low: 2, medium: 1, high: 0, ultra: 0 };
const NEAR = 60, FAR = 180, TAU = Math.PI * 2;

// Places in the model's frame (assets/system-world/island/models/boat.py): bow +x, starboard +z, waterline y = 0.
const LEAN = 24 * Math.PI / 180;
export const WHEEL = Object.freeze({ hub: Object.freeze([.42, .79, .36]), radius: .19, turn: 200 * Math.PI / 180 });
const WHEEL_AXIS = new THREE.Vector3(-Math.cos(LEAN), Math.sin(LEAN), 0), WHEEL_UP = new THREE.Vector3(Math.sin(LEAN), Math.cos(LEAN), 0);
const SCREW_Z = .42;
// The dial panel is .54 m wide and .17 m high; u runs to the driver's right, v from the top.
const PANEL = Object.freeze({ width: .54, height: .17, y: .085, pixels: Object.freeze([512, 192]) });
export const DIALS = Object.freeze({
  speed: Object.freeze({ x: .27 - .178, r: .053, from: 0, to: 70 }),
  revs: Object.freeze({ x: .27, r: .074, from: 0, to: 6 }),
  rudder: Object.freeze({ x: .27 + .178, r: .053, from: -1, to: 1 }),
});
const KNOTS = 1.9438, IDLE_REVS = .85, TOP_REVS = 5.6, REDRAW = 1 / 12, GAUGE_NEAR = 8;
// The robot at the wheel: its size beside the boat, where its hip rests on the seat cushion and how it sits.
export const DRIVER = Object.freeze({
  design: 'robot-technician', scale: .7, hip: Object.freeze([-.13, .445, .38]), stand: 1.056,
  thigh: -1.47, shin: 1.36, lean: .34, chin: -.24, upper: .224, fore: .25, grip: 1.3, follow: .85,
});

export const needle = (dial, value) => Math.PI * (.75 + 1.5 * clamp((value - dial.from) / (dial.to - dial.from), 0, 1));

// ---- instrument faces ----
const INK = '#2b231a', CREAM = '#f1e7cc', RED = '#b92118';
function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
function face(c, dial) {
  const { x, r } = dial, y = PANEL.y;
  const sheen = c.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r);
  sheen.addColorStop(0, '#fbf5e4'); sheen.addColorStop(.7, CREAM); sheen.addColorStop(1, '#d8c8a2');
  circle(c, x, y, r); c.fillStyle = sheen; c.fill();
  c.strokeStyle = 'rgba(60,45,25,.55)'; c.lineWidth = r * .045; circle(c, x, y, r * .965); c.stroke();
}
function tick(c, dial, angle, from, to, width, colour) {
  const { x, r } = dial, y = PANEL.y;
  c.strokeStyle = colour; c.lineWidth = r * width; c.beginPath();
  c.moveTo(x + Math.cos(angle) * r * from, y + Math.sin(angle) * r * from);
  c.lineTo(x + Math.cos(angle) * r * to, y + Math.sin(angle) * r * to); c.stroke();
}
function numeral(c, dial, angle, radius, text, size) {
  const { x, r } = dial, y = PANEL.y;
  // drawn in hundredths of the radius: fonts are not laid out reliably at sizes below one unit
  c.save(); c.translate(x + Math.cos(angle) * r * radius, y + Math.sin(angle) * r * radius); c.scale(r / 100, r / 100);
  c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 ' + size + 'px "Barlow Condensed", "Arial Narrow", sans-serif';
  c.fillText(text, 0, 0); c.restore();
}
// The parts that never move, drawn once. Units of the drawing are metres on the panel.
export function drawFaces(c) {
  const [w, h] = PANEL.pixels;
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); c.setTransform(w / PANEL.width, 0, 0, h / PANEL.height, 0, 0);
  const { speed, revs, rudder } = DIALS;
  for (const dial of [speed, revs, rudder]) face(c, dial);
  for (let v = 0; v <= 70; v += 5) {
    const a = needle(speed, v), major = v % 10 === 0;
    tick(c, speed, a, major ? .76 : .82, .92, major ? .045 : .025, INK);
    if (v % 20 === 0) numeral(c, speed, a, .54, String(v), 25);
  }
  numeral(c, speed, Math.PI / 2, .56, 'kn', 22);
  // the red sector of the engine
  c.strokeStyle = RED; c.lineWidth = revs.r * .07; c.beginPath(); c.arc(revs.x, PANEL.y, revs.r * .87, needle(revs, 5), needle(revs, 6)); c.stroke();
  for (let v = 0; v <= 30; v++) {
    const a = needle(revs, v / 5), major = v % 5 === 0;
    tick(c, revs, a, major ? .76 : .84, .92, major ? .04 : .018, v > 25 ? RED : INK);
    if (major) numeral(c, revs, a, .59, String(v / 5), 23);
  }
  numeral(c, revs, Math.PI / 2, .46, 'rpm', 17); numeral(c, revs, Math.PI / 2, .68, '×1000', 15);
  // the rudder: port in red, starboard in green, as the lights have it
  for (const [from, to, colour] of [[-1, -.08, RED], [.08, 1, '#1f7a45']]) {
    c.strokeStyle = colour; c.lineWidth = rudder.r * .09; c.beginPath(); c.arc(rudder.x, PANEL.y, rudder.r * .85, needle(rudder, from), needle(rudder, to)); c.stroke();
  }
  for (let v = -4; v <= 4; v++) tick(c, rudder, needle(rudder, v / 4), v % 2 ? .66 : .6, .78, v ? .03 : .06, INK);
  // a little hull seen from above
  const { x, r } = rudder, y = PANEL.y + r * .48;
  c.fillStyle = INK; c.beginPath(); c.moveTo(x, y - r * .3); c.quadraticCurveTo(x + r * .18, y - r * .05, x + r * .12, y + r * .24);
  c.lineTo(x - r * .12, y + r * .24); c.quadraticCurveTo(x - r * .18, y - r * .05, x, y - r * .3); c.fill();
}
export function drawNeedles(c, values) {
  const [w, h] = PANEL.pixels;
  c.setTransform(w / PANEL.width, 0, 0, h / PANEL.height, 0, 0);
  for (const key of ['speed', 'revs', 'rudder']) {
    const dial = DIALS[key], a = needle(dial, values[key]), x = dial.x, y = PANEL.y, r = dial.r;
    const nx = Math.cos(a), ny = Math.sin(a);
    c.fillStyle = RED; c.beginPath();
    c.moveTo(x + nx * r * .86, y + ny * r * .86);
    c.lineTo(x - ny * r * .05, y + nx * r * .05);
    c.lineTo(x - nx * r * .22, y - ny * r * .22);
    c.lineTo(x + ny * r * .05, y - nx * r * .05);
    c.closePath(); c.fill();
    c.fillStyle = '#a8813f'; circle(c, x, y, r * .11); c.fill();
    c.fillStyle = '#e6cd92'; circle(c, x - r * .025, y - r * .025, r * .045); c.fill();
  }
}

// ---- soft things on and above the water ----
const PLAIN_VERTEX = 'varying vec2 vUv;varying vec3 vNormalV,vEye;void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(position,1.0);vNormalV=normalMatrix*normal;vEye=-mv.xyz;gl_Position=projectionMatrix*mv;}';
// The shadow hugs the waterline and leaves the inside of the hull alone.
const SHADOW_FRAGMENT = `uniform float strength;varying vec2 vUv;
void main(){
  float x=vUv.x*12.0-6.0,z=abs(vUv.y*5.0-2.5);
  float w=1.13*pow(max(0.0,1.0-pow(max(x,0.0)/4.55,2.2)),0.7);
  float d=max(z-w,max(-4.15-x,x-4.55));
  float a=strength*(1.0-smoothstep(0.0,0.95,d))*smoothstep(-0.16,0.02,d);
  if(a<0.004)discard;
  gl_FragColor=vec4(0.005,0.02,0.035,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const CONE_FRAGMENT = `uniform float strength;varying vec2 vUv;varying vec3 vNormalV,vEye;
void main(){
  float along=1.0-vUv.y;
  float side=abs(dot(normalize(vNormalV),normalize(vEye)));
  float a=strength*pow(max(0.0,1.0-along),1.6)*side*side*smoothstep(0.0,0.05,along);
  gl_FragColor=vec4(vec3(1.0,0.86,0.62)*a,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const POOL_FRAGMENT = `uniform float strength;varying vec2 vUv;
void main(){
  vec2 p=vUv*2.0-1.0;
  float a=strength*pow(max(0.0,1.0-dot(p,p)),2.0);
  gl_FragColor=vec4(vec3(1.0,0.84,0.58)*a,1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const effect = (fragmentShader, additive) => new THREE.ShaderMaterial({
  vertexShader: PLAIN_VERTEX, fragmentShader, uniforms: { strength: { value: 0 } }, transparent: true, depthWrite: false,
  side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, defines: { SW_WORLD: '' },
});

export const LAMPS = Object.freeze({
  'lamp-red': [1, .035, .02], 'lamp-green': [.03, 1, .24], 'lamp-white': [1, .86, .62], beam: [1, .84, .58],
});

export function createBoat({ group, load, canvas = () => globalThis.document?.createElement('canvas') || null }) {
  const holder = new THREE.Group();
  holder.name = 'race-boat'; holder.visible = false; holder.rotation.order = 'YZX'; holder.userData.world = true;
  group.add(holder);
  const owned = [];
  const own = thing => { owned.push(thing); return thing; };
  const world = object => { object.userData.world = true; return object; };
  const basic = options => {
    const material = own(new THREE.MeshBasicMaterial(options));
    material.defines = { ...material.defines, SW_WORLD: '' };
    return material;
  };
  const lamps = Object.fromEntries(Object.keys(LAMPS).map(name => [name, basic({})]));
  const blur = basic({ color: 0x8b9398, transparent: true, opacity: .42, depthWrite: false, side: THREE.DoubleSide });
  const disc = own(new THREE.CircleGeometry(.215, 28).rotateY(Math.PI / 2));

  // instruments: the faces are kept on their own canvas and laid under the needles at every redraw
  const dialCanvas = canvas(), faceCanvas = canvas();
  let dials = null, dialTexture = null, gauges = null;
  if (dialCanvas && faceCanvas) {
    [dialCanvas.width, dialCanvas.height] = PANEL.pixels;
    [faceCanvas.width, faceCanvas.height] = PANEL.pixels;
    dials = dialCanvas.getContext('2d');
    drawFaces(faceCanvas.getContext('2d'));
    dialTexture = own(new THREE.CanvasTexture(dialCanvas));
    dialTexture.flipY = false; dialTexture.colorSpace = THREE.SRGBColorSpace; dialTexture.anisotropy = 8;
    gauges = basic({ map: dialTexture, alphaTest: .5 });
  }

  const shadow = world(new THREE.Mesh(own(new THREE.PlaneGeometry(12, 5).rotateX(-Math.PI / 2)), own(effect(SHADOW_FRAGMENT, false))));
  shadow.name = 'boat-shadow'; shadow.renderOrder = 12;
  // what lies on the water keeps the boat's heading but neither its pitch nor its roll
  const flat = world(new THREE.Group());
  flat.name = 'race-boat-water';
  flat.add(shadow);
  // the search light: a cone from the lamp over the bow and the patch it throws on the water
  const coneShape = own(new THREE.ConeGeometry(2.6, 17, 24, 1, true).translate(0, -8.5, 0).rotateZ(Math.PI / 2));
  const cone = world(new THREE.Mesh(coneShape, own(effect(CONE_FRAGMENT, true))));
  cone.name = 'boat-beam'; cone.position.set(2.17, 1.127, 0); cone.rotation.z = -.055; cone.renderOrder = 13; cone.visible = false;
  holder.add(cone);
  const pool = world(new THREE.Mesh(own(new THREE.PlaneGeometry(14, 6).rotateX(-Math.PI / 2)), own(effect(POOL_FRAGMENT, true))));
  pool.name = 'boat-pool'; pool.position.set(15.5, .07, 0); pool.renderOrder = 13; pool.visible = false;
  flat.add(pool);
  flat.visible = false;
  group.add(flat);

  const models = [null, null, null], asked = [false, false, false];
  let shown = null, tier = 'high', started = false, disposed = false, sky = null;
  let driver = null, driverAsked = false, driverSeen = false;
  let spin = 0, flap = 0, idle = 0, lastTick = -1, since = REDRAW, drawn = '';
  const values = { speed: 0, revs: 0, rudder: 0 };
  const turn = new THREE.Quaternion(), point = new THREE.Vector3();

  // The night as the city's lamps know it: the island materials share one uniform, which any of them hands out.
  function lampLight(material) {
    if (sky || !material?.onBeforeCompile) return;
    const probe = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    material.onBeforeCompile(probe);
    sky = probe.uniforms.swSky || null;
  }

  // Finds the moving parts of one level and dresses it.
  function rig(root) {
    const parts = {};
    for (const child of root.children) parts[child.name] = child;
    const meshes = part => { const list = []; part?.traverse(n => { if (n.isMesh) list.push(n); }); return list; };
    for (const name of Object.keys(LAMPS)) for (const mesh of meshes(parts[name])) { lampLight(mesh.material); mesh.material = lamps[name]; mesh.castShadow = false; }
    if (gauges) for (const mesh of meshes(parts.gauges)) { mesh.material = gauges; mesh.castShadow = false; }
    for (const name of ['drive', 'screws', 'pennant', 'throttle']) for (const mesh of meshes(parts[name])) mesh.castShadow = false;
    // one node carries both screws: each gets an axle of its own, or turning it would swing them round the keel
    const rotors = [], discs = [], blades = [];
    if (parts.screws) {
      for (const mesh of meshes(parts.screws)) {
        const geometry = mesh.geometry, position = geometry.attributes.position, index = geometry.index;
        for (const side of [-1, 1]) {
          const list = [];
          for (let i = 0; i < index.count; i += 3) if (position.getZ(index.getX(i)) * side > 0) list.push(index.getX(i), index.getX(i + 1), index.getX(i + 2));
          const half = own(new THREE.BufferGeometry());
          for (const [name, attribute] of Object.entries(geometry.attributes)) half.setAttribute(name, attribute);
          half.setIndex(list);
          const axle = world(new THREE.Group()), blade = world(new THREE.Mesh(half, mesh.material));
          axle.name = 'axle'; axle.position.z = SCREW_Z * side; blade.position.z = -SCREW_Z * side; blade.castShadow = false;
          axle.add(blade); parts.screws.add(axle); rotors.push(axle); blades.push(blade);
        }
        mesh.visible = false;
      }
      for (const side of [-1, 1]) {
        const ghost = world(new THREE.Mesh(disc, blur));
        ghost.name = 'blur'; ghost.position.z = SCREW_Z * side; ghost.visible = false;
        parts.screws.add(ghost); discs.push(ghost);
      }
    }
    const offset = parts.screws && parts.drive ? parts.screws.position.clone().sub(parts.drive.position) : null;
    return { root, parts, rotors, discs, blades, offset };
  }

  function want(level) {
    if (asked[level] || disposed) return;
    asked[level] = true;
    Promise.resolve(load('race-boat', level)).then(root => {
      if (disposed) return;
      const model = rig(root);
      model.root.visible = false;
      holder.add(model.root);
      models[level] = model;
    }).catch(error => { console.warn('System World: race boat', error); });
  }
  // The wanted level, or the nearest one that is there.
  function pick(level) {
    want(level);
    const found = models[level] || models[level - 1] || models[level + 1] || models[level - 2] || models[level + 2] || null;
    if (found === shown) return;
    if (shown) shown.root.visible = false;
    shown = found;
    if (shown) shown.root.visible = true;
  }

  // ---- the robot at the wheel ----
  function seatDriver(root) {
    const node = name => root.getObjectByName(name);
    const torso = node('torso'), head = node('head');
    const sides = ['l', 'r'].map(s => ({ leg: node('leg_' + s), shin: node('shin_' + s), arm: node('arm_' + s), fore: node('forearm_' + s) }));
    if (!torso || sides.some(s => !s.leg || !s.shin || !s.arm || !s.fore)) return null;
    for (const name of ['contact', 'parcel']) { const spare = node(name); if (spare) spare.visible = false; }
    for (const side of sides) { side.leg.rotation.set(DRIVER.thigh, 0, 0); side.shin.rotation.set(DRIVER.shin, 0, 0); }
    torso.rotation.set(DRIVER.lean, 0, 0);
    if (head) head.rotation.set(DRIVER.chin, 0, 0);
    root.scale.setScalar(DRIVER.scale);
    root.rotation.set(0, Math.PI / 2, 0);
    root.position.set(DRIVER.hip[0], DRIVER.hip[1] - DRIVER.stand * DRIVER.scale, DRIVER.hip[2]);
    root.visible = false;
    root.userData.world = true;
    return { root, sides, turned: null };
  }
  const shoulder = new THREE.Vector3(), hand = new THREE.Vector3(), reach = new THREE.Vector3(), pole = new THREE.Vector3(), elbow = new THREE.Vector3();
  const unturn = new THREE.Quaternion(), parentTurn = new THREE.Quaternion(), down = new THREE.Vector3(0, -1, 0), aim = new THREE.Vector3();
  // A point of the robot's skeleton, and the turn of one of its bones, in the boat's frame.
  function boatPoint(object, out) {
    out.set(0, 0, 0);
    for (let n = object; n && n !== holder; n = n.parent) out.applyMatrix4(n.matrix);
    return out;
  }
  function boatTurn(object, out) {
    out.identity();
    for (let n = object; n && n !== holder; n = n.parent) out.premultiply(n.quaternion);
    return out;
  }
  // Turns a limb (whose bone hangs along -y) towards `aim`, a direction in the boat's frame.
  function aimLimb(limb) {
    unturn.copy(boatTurn(limb.parent, parentTurn)).invert();
    limb.quaternion.setFromUnitVectors(down, aim.normalize().applyQuaternion(unturn));
    limb.updateMatrix();
  }
  // Both hands on the rim; they go round with the wheel as far as arms can, then let it run through.
  function steer(rudder) {
    if (driver.turned === rudder) return;
    driver.turned = rudder;
    const carried = -rudder * DRIVER.follow;
    driver.root.traverse(n => n.updateMatrix());
    for (let i = 0; i < 2; i++) {
      const limbs = driver.sides[i];
      // the left arm is on the starboard side of the model, seen along the bow
      const out = i ? -1 : 1, angle = out * DRIVER.grip + carried;
      hand.copy(WHEEL_UP).multiplyScalar(Math.cos(angle) * WHEEL.radius);
      hand.z += Math.sin(angle) * WHEEL.radius;
      hand.addScaledVector(WHEEL_AXIS, .035).add(point.fromArray(WHEEL.hub));
      boatPoint(limbs.arm, shoulder);
      reach.subVectors(hand, shoulder);
      const a = DRIVER.upper, b = DRIVER.fore, far = clamp(reach.length(), Math.abs(a - b) + .001, a + b - .001);
      reach.normalize();
      // the elbows hang down and out
      pole.set(-.15, -1, out * .75);
      pole.addScaledVector(reach, -pole.dot(reach)).normalize();
      const along = (a * a - b * b + far * far) / (2 * far);
      elbow.copy(shoulder).addScaledVector(reach, along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
      aim.subVectors(elbow, shoulder);
      aimLimb(limbs.arm);
      aim.subVectors(hand, elbow);
      aimLimb(limbs.fore);
    }
  }
  function wantDriver(level) {
    if (driverAsked || disposed) return;
    driverAsked = true;
    Promise.resolve(load(DRIVER.design, level)).then(root => {
      if (disposed) return;
      driver = seatDriver(root);
      if (driver) holder.add(driver.root);
    }).catch(error => { console.warn('System World: driver', error); });
  }

  function instruments(dt, state, seen) {
    if (!dials) return;
    const k = state.calm ? 1 : 1 - Math.exp(-9 * dt);
    const revs = state.engine ? IDLE_REVS + (TOP_REVS - IDLE_REVS) * clamp(state.revs, 0, 1) : 0;
    values.speed += (Math.abs(state.speed) * KNOTS - values.speed) * k;
    values.revs += (revs - values.revs) * k;
    values.rudder += (state.rudder - values.rudder) * k;
    since += dt;
    if (drawn && (!seen || since < REDRAW)) return;
    const key = values.speed.toFixed(1) + ' ' + values.revs.toFixed(2) + ' ' + values.rudder.toFixed(2);
    if (key === drawn) return;
    drawn = key; since = 0;
    dials.setTransform(1, 0, 0, 1, 0, 0);
    dials.clearRect(0, 0, dialCanvas.width, dialCanvas.height);
    dials.drawImage(faceCanvas, 0, 0);
    drawNeedles(dials, values);
    dialTexture.needsUpdate = true;
  }

  function animate(dt, state) {
    const { parts, rotors, discs, blades, offset } = shown;
    parts.wheel?.quaternion.setFromAxisAngle(WHEEL_AXIS, -state.rudder * WHEEL.turn);
    if (parts.throttle) parts.throttle.rotation.z = -state.thrust * .55;
    if (parts.drive) {
      parts.drive.rotation.y = state.rudder * .45;
      if (offset) {
        turn.setFromAxisAngle(point.set(0, 1, 0), parts.drive.rotation.y);
        parts.screws.position.copy(offset).applyQuaternion(turn).add(parts.drive.position);
        parts.screws.rotation.y = parts.drive.rotation.y;
      }
    }
    // screws: at speed the blades would only strobe, so a faint disc stands for them
    const rate = state.engine ? state.thrust * 52 : 0, fast = !!state.engine && Math.abs(state.thrust) > .3;
    spin = (spin + clamp(rate * dt, -.5, .5)) % TAU;
    for (let i = 0; i < rotors.length; i++) rotors[i].rotation.x = i % 2 ? -spin : spin;
    for (let i = 0; i < blades.length; i++) blades[i].visible = !fast;
    for (let i = 0; i < discs.length; i++) discs[i].visible = fast;
    if (parts.pennant) {
      // the wind it meets: a light breeze and the boat's own way
      const wind = 2.4 + Math.abs(state.speed), stretched = smooth(1.5, 12, wind);
      if (!state.calm) flap = (flap + dt * (3.5 + wind * 1.15)) % (TAU * 16);
      const wave = state.calm ? 0 : Math.sin(flap) + .35 * Math.sin(flap * 2.25);
      const swing = (.34 - .2 * stretched) * wave * .7 + clamp((state.slip || 0) / 8, -.35, .35);
      parts.pennant.rotation.set(.1 * wave * stretched, swing, .95 * (1 - stretched), 'YZX');
    }
  }

  function update(dt, state, view, mode) {
    if (disposed || !started) return;
    if (!state) { holder.visible = false; flat.visible = false; return; }
    dt = dt > 0 ? Math.min(dt, .1) : 0;
    const eye = view?.position;
    const distance = eye ? Math.hypot(eye.x - state.x, eye.y - state.y, eye.z - state.z) : 0;
    const riding = !!(state.engine || state.aboard);
    const base = TIER_LEVEL[tier] ?? 0;
    pick(riding || distance < NEAR ? base : distance < FAR ? Math.max(base, 1) : 2);

    holder.visible = true;
    holder.position.set(state.x, state.y, state.z);
    holder.rotation.set(state.roll, state.heading, state.pitch);
    // nobody moves the voyage in the overview: the boat at the quay still rides a little there
    if (state.tick === lastTick && !state.calm) {
      idle = (idle + dt) % (TAU * 100);
      holder.position.y += .025 * Math.sin(idle * 1.35);
      holder.rotation.x += .012 * Math.sin(idle * .9);
    }
    lastTick = state.tick;

    flat.visible = distance < 140;
    flat.position.set(state.x, state.y, state.z);
    flat.rotation.y = state.heading;
    shadow.position.y = .045;
    shadow.material.uniforms.strength.value = state.airborne ? .18 : .48;

    const glow = smooth(.14, .5, sky ? sky.value.x : 0);
    for (const name in LAMPS) lamps[name].color.fromArray(LAMPS[name]).multiplyScalar(.09 + glow * (name === 'beam' ? 7 : 4.2));
    if (gauges) gauges.color.setScalar(.92 - .42 * glow);
    const shining = riding && glow > .02 && tier !== 'low';
    cone.visible = pool.visible = shining;
    if (shining) {
      // seen from the seat the cone mostly stands in the way of the view: there it stays faint
      cone.material.uniforms.strength.value = (mode === 'helm' ? .07 : .2) * glow;
      pool.material.uniforms.strength.value = .22 * glow;
    }

    if (shown) animate(dt, state);
    instruments(dt, state, mode === 'helm' || distance < GAUGE_NEAR);

    if (state.aboard) wantDriver(base);
    if (driver) {
      // never around the camera: it appears once the view has left the seat
      let seen = false;
      if (state.aboard && mode !== 'helm' && eye) {
        holder.updateMatrix();
        point.set(DRIVER.hip[0] + .03, DRIVER.hip[1] + .72, DRIVER.hip[2]).applyMatrix4(holder.matrix);
        seen = point.distanceTo(eye) > (driverSeen ? 1.6 : 1.9);
      }
      driver.root.visible = driverSeen = seen;
      if (seen) steer(Math.round(state.rudder * 100) / 100);
    }
  }

  return {
    start() { started = true; },
    setTier(value) { tier = value; },
    update,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const thing of owned) thing.dispose();
      owned.length = 0;
      holder.removeFromParent();
      flat.removeFromParent();
      holder.clear();
      flat.clear();
    },
  };
}
