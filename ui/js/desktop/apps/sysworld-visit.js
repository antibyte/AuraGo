// The world visit: from "E Einsteigen" at a berth to stepping ashore again, the picture camera belongs to it in world
// metres (the boat, then the walk on an island). The scene calls it; it alone builds the voyage, the isle walk and the
// boat camera. No three.js, no DOM; scripts/test-system-world-visit.mjs.
//
// createVisit({rig, ground, sea, circles, reduced, addStop, onChange, onSound, voyage?, walk?, boatCamera?})
//   rig          sysworld-view.js            ground(x, z)   terrain height     sea(x, z, t)   water height
//   circles()    moving craft and buoys as {x, z, r}[] (world)                 reduced()      reduced motion
//   addStop      the E registry (sysworld-stops.js); boarding at the city quay is a plan stop registered here
//   onChange(v)  v = {state, id, from, speed (km/h), current, hint}; state 'off' | 'boarding' | 'boat' | 'mooring' |
//                'island' | 'choose' (reduced motion: offer the islands as a list, then goTo). `hint` is true once per
//                session, for the first seconds of the first ride or until the first key.
//   onSound(kind, x, y, z)
//   voyage, walk, boatCamera: replace the own ones (tests)
// advance(dt, t, keys) returns the camera pose {position, quaternion, fov, cut} in world metres while active, else null.
// candidates() returns what E does right now as {kind, id, label, fallback, x?, z?}[] (not the registered stops).
// ear() is the world place and facing {x, y, z, fx, fz} of the visitor. boatState() is the voyage state (moored at the
// harbour while off) with what the boat's look and sound need on top: {engine, aboard, helm, calm (reduced motion), tick,
// camX, camY, camZ, camFX, camFZ}. view() is 'chase' | 'helm'.
//
// The boat remembers its berth while the visitor is out. Whoever leaves the visit (Escape, overview, teleport) ends up
// in the city, where the only berth is the quay: the boat waits there again, or it could never be boarded.
import { createVoyage, jettyBoxes } from './sysworld-voyage.js';
import { createIsleWalk } from './sysworld-isle-walk.js';
import { createBoatCamera, boatCameraLimits as C } from './sysworld-boat-camera.js';
import { BERTHS, JETTIES, HARBOUR_PLAN, berth } from './sysworld-isles.js';
import { mapPoint, toWorld, landScale } from './sysworld-land.js';
import { groundHeight } from './sysworld-exploration.js';
import { boats } from './sysworld-island-city-layout.js';

export const visitTimes = Object.freeze({
  // boarding: the whole movement, the step into the seat, when the camera starts to float back (chase, helm), the key
  board: 1.9, seat: 1.25, back: 1.05, backHelm: 1.4, key: .95,
  // stepping ashore after the boat lies still; how long a jump to the quay holds the view so the city notices it
  ashore: 1.9, arrive: .12,
  hint: 6, mooringLimit: 24,
});
// Length and beam of the craft moored at the quay (lods[0].bounds of the island kit).
export const MOORED = Object.freeze({
  'gondola': Object.freeze([6.8, 1.3]), 'sail-skiff': Object.freeze([5.45, 1.92]), 'harbour-launch': Object.freeze([9.05, 2.97]),
});
// The tidal turbine stands in the basin at plan (0, 96); its footing reaches 4.4 plan metres out.
const TURBINE_PLAN = Object.freeze([0, 96, 4.4]);
// The stop at the quay lies between the step and the boat, so it is in front of whoever walks up to the edge.
const QUAY_STOP = Object.freeze({ x: HARBOUR_PLAN.boat[0], z: 80, range: 4 });

const T = visitTimes, TAU = Math.PI * 2, EYE_PLAN = 2.4, STREET_LENS = 43, NO_KEYS = new Set();
// SHIPSHAPE: how far from the keel line, in metres, the visitor is still standing upright.
const BERTH_STOP_RANGE = 3.2, BERTH_STOP_BACK = 3.6, SHIPSHAPE = 1.75;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = t => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
const smoother = t => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);
const mix = (a, b, k) => a + (b - a) * k;
const turnTo = (a, b, k) => a + wrap(b - a) * k;

export function mooredBoxes() {
  return boats().map(b => ({ x: b.x, z: b.z, heading: b.yaw, length: MOORED[b.asset][0], width: MOORED[b.asset][1] }));
}
export function turbineCircle() {
  const [x, z, r] = TURBINE_PLAN, at = toWorld(x, z, { x: 0, z: 0 });
  return { x: at.x, z: at.z, r: r * landScale(x, z) };
}

// Ry(yaw)·Rx(pitch)
function look4(out, yaw, pitch) {
  const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sp = Math.sin(pitch / 2), cp = Math.cos(pitch / 2);
  out[0] = cy * sp; out[1] = sy * cp; out[2] = -sy * sp; out[3] = cy * cp;
  return out;
}
function slerp4(out, a, b, k) {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const sign = dot < 0 ? -1 : 1;
  dot = Math.min(1, dot * sign);
  let wa = 1 - k, wb = k;
  if (dot < .9995) {
    const angle = Math.acos(dot), s = Math.sin(angle);
    wa = Math.sin(wa * angle) / s; wb = Math.sin(wb * angle) / s;
  }
  let length = 0;
  for (let i = 0; i < 4; i++) { const v = a[i] * wa + b[i] * wb * sign; out[i] = v; length += v * v; }
  length = Math.sqrt(length);
  for (let i = 0; i < 4; i++) out[i] /= length;
  return out;
}
// Yaw (0 looks along -z), pitch and forward of a view quaternion [x, y, z, w].
function facing(q, out) {
  const [x, y, z, w] = q, fx = -2 * (x * z + w * y), fy = -2 * (y * z - w * x), fz = -(1 - 2 * (x * x + y * y));
  out.fx = fx; out.fz = fz; out.yaw = Math.atan2(-fx, -fz); out.pitch = Math.asin(clamp(fy, -1, 1));
  return out;
}

export function createVisit({ rig, ground, sea, circles = () => [], reduced = () => false, addStop = null,
  onChange = null, onSound = null, voyage = null, walk = null, boatCamera = null } = {}) {
  const harbour = BERTHS[0];
  const turbine = turbineCircle(), rounds = [];
  function obstacles() {
    const moving = circles();
    let n = 0;
    for (let i = 0; i < moving.length; i++) rounds[n++] = moving[i];
    rounds[n++] = turbine;
    rounds.length = n;
    return rounds;
  }
  const craft = voyage || createVoyage({ ground, sea, circles: obstacles, boxes: [...jettyBoxes(), ...mooredBoxes()] });
  const stroll = walk || createIsleWalk({ ground });
  const camera = boatCamera || createBoatCamera();

  // `at` is the berth the boat lies at (or last left), `from` where the visitor got in, `goal` where the boat is going.
  let mode = 'off', at = harbour, from = harbour, goal = null, back = 'off', phase = '';
  let time = 0, calls = 0, clock = 0, ping = 0, hintLeft = 0, hinted = false, tied = false, keyed = false;
  // `last`: this advance ended the visit and still hands out its picture. `jumped`: the next picture is a cut.
  let aboard = false, engine = false, last = false, jumped = false, gone = false;
  let lookYaw = 0, lookPitch = 0, walkY = 0;
  const home = { yaw: harbour.step.yaw, pitch: 0 };
  let seats = null; // sysworld-isle-view.js: bench, lounger, telescope
  const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: [0, 0, 0, 1], fov: STREET_LENS, cut: false };
  const start = { x: 0, y: 0, z: 0, q: [0, 0, 0, 1], yaw: 0, pitch: 0 };
  const stand = { x: 0, y: 0, z: 0, yaw: 0 };
  const view = { x: 0, y: 0, z: 0, q: [0, 0, 0, 1], fov: C.fov };
  const qa = [0, 0, 0, 1], qb = [0, 0, 0, 1], towards = { fx: 0, fz: -1, yaw: 0, pitch: 0 };
  const ear = { x: 0, y: 0, z: 0, fx: 0, fz: -1 };
  const walkInput = { forward: 0, right: 0, run: false, yaw: 0 };
  const drive = { forward: 0, turn: 0, boost: false };
  const env = { ground, sea, t: 0, reduced: false };
  const sent = { state: 'off', id: harbour.id, speed: 0, current: false, hint: false };
  const berthStops = new Map(JETTIES.map(j => { const [x, z] = j.at(j.length - BERTH_STOP_BACK, 0); return [j.id, { x, z }]; }));

  const state = craft.state;
  function extras() {
    state.engine = engine; state.aboard = aboard; state.helm = camera.view() === 'helm' ? 1 : 0; state.calm = !!reduced();
  }
  craft.settle(harbour);
  extras();
  state.tick = 0; state.camX = 0; state.camY = 0; state.camZ = 0; state.camFX = 0; state.camFZ = -1;

  const sound = kind => onSound?.(kind, state.x, state.y, state.z);
  const viewPosition = () => rig?.camera?.position || pose.position;

  function emit() {
    if (!onChange || mode === 'arriving') return;
    const speed = mode === 'off' || mode === 'island' || mode === 'choose' ? 0 : Math.round(Math.abs(state.speed) * 3.6);
    const current = mode === 'boat' && state.current > .12;
    const hint = mode === 'boat' && hintLeft > 0;
    const id = mode === 'mooring' ? goal.id : mode === 'off' ? harbour.id : at.id;
    if (sent.state === mode && sent.id === id && sent.speed === speed && sent.current === current && sent.hint === hint) return;
    sent.state = mode; sent.id = id; sent.speed = speed; sent.current = current; sent.hint = hint;
    onChange({ state: mode, id, from: from.id, speed, current, hint });
  }

  // Where the visitor stands on a berth, into `stand`. On an island the walk begins (or waits) there.
  function standAt(b) {
    const step = b.step;
    stand.yaw = step.yaw;
    if (step.plan) {
      // exactly the eye the city camera has when it takes over again
      const { x, z } = step.plan;
      mapPoint({ x, y: EYE_PLAN + groundHeight(x, z), z }, stand);
    } else {
      const w = stroll.enter({ x: step.x, z: step.z, yaw: step.yaw });
      stand.x = w.x; stand.y = w.y; stand.z = w.z; walkY = w.y;
    }
  }
  function show(x, y, z, q, fov) {
    pose.position.x = x; pose.position.y = y; pose.position.z = z;
    if (q !== pose.quaternion) for (let i = 0; i < 4; i++) pose.quaternion[i] = q[i];
    pose.fov = fov;
  }
  const showStand = () => show(stand.x, stand.y, stand.z, look4(qa, stand.yaw, mode === 'arriving' ? home.pitch : 0), STREET_LENS);

  // The picture as it is now: where a movement starts.
  function capture() {
    const c = rig?.camera;
    if (c) {
      start.x = c.position.x; start.y = c.position.y; start.z = c.position.z;
      const q = c.quaternion;
      start.q[0] = q.x ?? q[0]; start.q[1] = q.y ?? q[1]; start.q[2] = q.z ?? q[2]; start.q[3] = q.w ?? q[3];
    } else {
      start.x = stand.x; start.y = stand.y; start.z = stand.z; look4(start.q, stand.yaw, 0);
    }
    facing(start.q, towards); start.yaw = towards.yaw; start.pitch = towards.pitch;
  }

  // The boat camera's own pose, kept running so that a movement can end in it (or start from it).
  function boatView(dt, t) {
    env.t = t; env.reduced = reduced();
    const p = camera.step(dt, state, env);
    view.x = p.position.x; view.y = p.position.y; view.z = p.position.z; view.fov = p.fov;
    for (let i = 0; i < 4; i++) view.q[i] = p.quaternion[i];
    return view;
  }

  // ---- boarding: over the gunwale into the seat, then back over the stern ----
  function boarding(dt, t) {
    time += dt;
    const helm = camera.view() === 'helm';
    const h = from.heading, fx = Math.cos(h), fz = -Math.sin(h), rx = Math.sin(h), rz = Math.cos(h);
    const dx = start.x - from.x, dz = start.z - from.z;
    const along = dx * fx + dz * fz, across = dx * rx + dz * rz, side = across < 0 ? -1 : 1;
    const e = smoother(time / (helm ? T.backHelm + .3 : T.seat));
    // lateral place measured towards the side the visitor comes from; the seat may lie beyond the centre line
    const first = Math.abs(across), seat = C.eyeZ * side;
    const d = mix(first, seat, e), x = mix(along, C.eyeX, smooth(e / .6));
    // stay upright until the gunwale is reached, so no quay, jetty or coaming is ever close
    const down = smooth((SHIPSHAPE - d) / (SHIPSHAPE - seat));
    // the moored boat moves gently under the visitor's feet
    const px = from.x + fx * x + rx * d * side + (state.x - from.x) * down;
    const pz = from.z + fz * x + rz * d * side + (state.z - from.z) * down;
    const py = mix(start.y, state.y + C.eyeY, down) + .1 * Math.sin(Math.PI * e);
    const bend = Math.sin(Math.PI * e);
    look4(qa, turnTo(start.yaw, state.heading - Math.PI / 2, smooth(e / .8)), mix(start.pitch, C.helmDip, e) - .3 * bend * bend);
    slerp4(qa, start.q, qa, smooth(e / .25));
    const cam = boatView(dt, t);
    const begin = helm ? T.backHelm : T.back, m = smoother((time - begin) / (T.board - begin));
    const rise = Math.min(.6, Math.hypot(cam.x - px, cam.y - py, cam.z - pz) * .08) * Math.sin(Math.PI * m);
    slerp4(qb, qa, cam.q, m);
    show(mix(px, cam.x, m), mix(py, cam.y, m) + rise, mix(pz, cam.z, m), qb, mix(STREET_LENS, cam.fov, smooth(time / T.board)));
    if (!keyed && time >= T.key) { keyed = true; aboard = true; engine = true; sound('boat-start'); }
    if (time >= T.board) {
      mode = 'boat'; tied = true; time = 0;
      if (!hinted) { hinted = true; hintLeft = T.hint; }
    }
  }

  // ---- stepping ashore: from where the camera is, over the driver's shoulder and the gunwale, onto the planks ----
  function stepAshore() {
    mode = 'mooring'; phase = 'ashore'; time = 0; tied = false; hintLeft = 0;
    standAt(goal);
  }
  function ashore(dt, t) {
    time += dt;
    const cam = boatView(dt, t), e = smoother(time / T.ashore);
    const h = state.heading, fx = Math.cos(h), fz = -Math.sin(h), rx = Math.sin(h), rz = Math.cos(h);
    const side = (stand.x - state.x) * rx + (stand.z - state.z) * rz < 0 ? -1 : 1;
    // over the shoulder, then high above the gunwale on the shore side
    const sx = C.eyeX - 1.35, sz = C.eyeZ * .5 + side * .15, sy = state.y + 2.45;
    const gx = -.2, gz = side * 1.9, gy = Math.max(stand.y, state.y + 2.25) + .1;
    const u = 1 - e, a = u * u * u, b = 3 * u * u * e, c = 3 * u * e * e, d = e * e * e;
    const x = a * cam.x + b * (state.x + fx * sx + rx * sz) + c * (state.x + fx * gx + rx * gz) + d * stand.x;
    const y = a * cam.y + b * sy + c * gy + d * stand.y;
    const z = a * cam.z + b * (state.z + fz * sx + rz * sz) + c * (state.z + fz * gx + rz * gz) + d * stand.z;
    facing(cam.q, towards);
    const bend = Math.sin(Math.PI * e);
    look4(qa, turnTo(towards.yaw, stand.yaw, smooth(e)), mix(towards.pitch, 0, smooth(e)) - .26 * bend * bend);
    slerp4(qa, cam.q, qa, smooth(e / .25));
    show(x, y, z, qa, mix(cam.fov, STREET_LENS, smooth(e)));
    // the engine stops on the way; the seat counts as empty only when the camera is right above it, so that the
    // driver's figure leaves the picture unseen
    if (e > .35) engine = false;
    if (e > .65) aboard = false;
    if (time >= T.ashore) { showStand(); arrive(goal); }
  }

  // The visitor stands on the berth `b`, the boat lies there.
  function arrive(b) {
    at = from = b; goal = null; aboard = engine = tied = false; hintLeft = 0; phase = '';
    lookYaw = b.step.yaw; lookPitch = 0;
    if (b === harbour) { mode = 'off'; last = true; home.yaw = b.step.yaw; home.pitch = 0; }
    else mode = 'island';
  }

  function moor(b) {
    mode = 'mooring'; phase = 'dock'; goal = b; time = 0; tied = false; hintLeft = 0;
    craft.moor(b);
  }

  function docking(dt, t) {
    time += dt;
    if (state.moored !== goal.id && time > T.mooringLimit) craft.settle(goal);
    const cam = boatView(dt, t);
    show(cam.x, cam.y, cam.z, cam.q, cam.fov);
    if (state.moored === goal.id) { sound('boat-moor'); stepAshore(); }
  }

  function walking(dt, keys) {
    // seated, the feet stay where they are: the keys only stand the visitor up
    const feet = seats?.active() ? NO_KEYS : keys;
    walkInput.forward = (feet.has('KeyW') || feet.has('ArrowUp') ? 1 : 0) - (feet.has('KeyS') || feet.has('ArrowDown') ? 1 : 0);
    walkInput.right = (feet.has('KeyD') || feet.has('ArrowRight') ? 1 : 0) - (feet.has('KeyA') || feet.has('ArrowLeft') ? 1 : 0);
    walkInput.run = feet.has('ShiftLeft');
    walkInput.yaw = lookYaw;
    const w = stroll.step(dt, walkInput);
    walkY = w.y;
    show(w.x, w.y + (reduced() ? 0 : w.bob), w.z, look4(pose.quaternion, lookYaw, lookPitch), STREET_LENS);
    const sat = seats?.step(dt, keys, pose, reduced());
    if (sat) show(sat.position.x, sat.position.y, sat.position.z, sat.quaternion, sat.fov || STREET_LENS);
  }

  function sailing(dt, t, keys) {
    drive.forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    drive.turn = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    drive.boost = keys.has('ShiftLeft');
    if (tied && drive.forward) { tied = false; craft.cast(drive.forward); }
    if (hintLeft > 0) hintLeft = drive.forward || drive.turn || drive.boost ? 0 : Math.max(0, hintLeft - dt);
    craft.advance(dt, t, drive);
    const cam = boatView(dt, t);
    show(cam.x, cam.y, cam.z, cam.q, cam.fov);
  }

  function listen() {
    // on an island the ears are where the feet are; on the water at the boat; else at the picture
    const here = mode !== 'off' || last;
    const onBoat = mode === 'boat' || (mode === 'mooring' && phase === 'dock');
    const p = here ? pose.position : viewPosition();
    ear.x = onBoat ? state.x : p.x; ear.z = onBoat ? state.z : p.z;
    ear.y = onBoat ? state.y + 1.3 : mode === 'island' ? walkY : p.y;
    if (!here) return;
    facing(pose.quaternion, towards);
    const l = Math.hypot(towards.fx, towards.fz);
    if (l > 1e-3) { ear.fx = towards.fx / l; ear.fz = towards.fz / l; }
  }

  function publish() {
    extras();
    state.tick++;
    const p = mode !== 'off' || last ? pose.position : viewPosition();
    state.camX = p.x; state.camY = p.y; state.camZ = p.z;
    listen();
    state.camFX = ear.fx; state.camFZ = ear.fz;
  }

  function advance(dt, t, keys = NO_KEYS) {
    if (gone) return null;
    dt = dt > 0 ? Math.min(dt, .1) : 0;
    clock += dt;
    last = false;
    if (mode === 'off') {
      const eye = viewPosition(), far = Math.hypot(eye.x - state.x, eye.z - state.z);
      // the boat at the quay rides the swell as long as it can be seen
      if (far < 320) craft.advance(dt, t, null);
      // the boat's sounds are fetched only when the visitor comes up to it
      if (Math.hypot(far, eye.y - state.y) < 25 && clock >= ping) { ping = clock + 1.5; sound('boat-near'); }
      publish();
      return null;
    }
    if (mode === 'boat') sailing(dt, t, keys);
    else {
      craft.advance(dt, t, null);
      if (mode === 'boarding') boarding(dt, t);
      else if (mode === 'mooring') { if (phase === 'dock') docking(dt, t); else ashore(dt, t); }
      else if (mode === 'island') walking(dt, keys);
      else if (mode === 'choose') show(start.x, start.y, start.z, look4(pose.quaternion, lookYaw, lookPitch), STREET_LENS);
      else if (mode === 'arriving') {
        showStand();
        time += dt;
        if (++calls >= 3 && time >= T.arrive) { mode = 'off'; last = true; }
      }
    }
    publish();
    emit();
    pose.cut = jumped;
    jumped = false;
    return pose;
  }

  function board() {
    if (gone || (mode !== 'off' && mode !== 'island')) return;
    const b = mode === 'island' ? at : harbour;
    back = mode; from = b;
    if (b === harbour) standAt(harbour);
    else { stand.x = pose.position.x; stand.y = pose.position.y; stand.z = pose.position.z; stand.yaw = lookYaw; }
    capture();
    // nobody boards from across the city: such a call starts at the step, with a cut
    if (b === harbour && Math.hypot(start.x - stand.x, start.z - stand.z) > 14) {
      start.x = stand.x; start.y = stand.y; start.z = stand.z; look4(start.q, stand.yaw, 0); start.yaw = stand.yaw; start.pitch = 0;
      jumped = true;
    }
    if (reduced()) {
      mode = 'choose'; lookYaw = start.yaw; lookPitch = start.pitch;
    } else {
      mode = 'boarding'; time = 0; keyed = false;
      camera.reset();
      sound('boat-near');
    }
    show(start.x, start.y, start.z, start.q, STREET_LENS);
    publish();
    emit();
  }

  // `toBoat`: someone who asks for the harbour wants the boat before them; coming home by water one looks at the city.
  function goTo(id, toBoat) {
    const b = berth(id);
    if (!b || gone) return;
    seats?.drop();
    craft.settle(b);
    at = from = b; goal = null; aboard = engine = tied = false; hintLeft = 0; phase = '';
    camera.reset();
    standAt(b);
    if (b === harbour) { home.yaw = stand.yaw += toBoat ? Math.PI : 0; home.pitch = toBoat ? -.42 : 0; }
    showStand();
    jumped = true;
    lookYaw = stand.yaw; lookPitch = 0;
    // the quay belongs to the city: hold the picture a moment, so that the city lets go of its visitor and takes them back
    if (b === harbour) { mode = 'arriving'; time = 0; calls = 0; }
    else mode = 'island';
    publish();
    emit();
  }

  function atBerthStop() {
    const s = berthStops.get(at.id);
    return Math.hypot(pose.position.x - s.x, pose.position.z - s.z) < BERTH_STOP_RANGE ? s : null;
  }

  function interact() {
    if (mode === 'boat') {
      if (tied) { goal = at; stepAshore(); }
      else {
        const b = craft.near();
        if (!b) return;
        if (reduced()) goTo(b.id); else moor(b);
      }
    } else if (mode === 'island') {
      if (seats?.seated()) seats.stand();
      else if (atBerthStop()) board();
      return;
    } else if (mode === 'choose') {
      mode = back;
      if (mode === 'island') { lookYaw = start.yaw; lookPitch = start.pitch; }
      else { at = from = harbour; showStand(); }
    } else return;
    publish();
    emit();
  }

  function leave() {
    if (mode === 'off') return;
    seats?.drop();
    craft.settle(harbour);
    at = from = harbour; goal = null; phase = ''; mode = 'off';
    aboard = engine = tied = false; hintLeft = 0; jumped = false; last = false;
    camera.reset();
    extras();
    state.tick++;
    emit();
  }

  const stopBoard = addStop?.({ kind: 'board', id: harbour.id, x: QUAY_STOP.x, z: QUAY_STOP.z, range: QUAY_STOP.range, world: false,
    label: 'sysworld.visit.board', fallback: 'Board', start: board });

  return {
    active: () => mode !== 'off',
    get state() { return mode; },
    board, goTo, advance, interact, leave,
    // The seats of the islands (sysworld-isle-view.js) are driven from here; standUp() and zoom() say whether they did something.
    useSeats(view) { seats = view; view.attach(); },
    // where the city's camera looks when it takes over at the quay
    home,
    standUp: () => mode === 'island' && !!seats?.stand(),
    zoom: delta => mode === 'island' && !!seats?.zoom(delta),
    look(dx, dy) {
      if (mode === 'island' && seats?.seated()) { seats.look(dx, dy); return; }
      if (mode === 'boat' || (mode === 'mooring' && phase === 'dock')) camera.look(dx, dy);
      else if (mode === 'island' || mode === 'choose') {
        lookYaw = wrap(lookYaw - dx * .0025); lookPitch = clamp(lookPitch - dy * .0025, -1.35, 1.35);
      }
    },
    toggleView() {
      if (mode !== 'boat' && mode !== 'boarding' && mode !== 'mooring') return;
      camera.toggle();
      hintLeft = 0;
      extras();
    },
    view: () => camera.view(),
    candidates() {
      if (mode === 'boat') {
        if (tied) return [{ kind: 'moor', id: at.id, label: 'sysworld.visit.ashore', fallback: 'Step ashore' }];
        const b = craft.near();
        return b ? [{ kind: 'moor', id: b.id, label: 'sysworld.visit.moor', fallback: 'Dock', x: b.x, z: b.z }] : [];
      }
      if (mode === 'island') {
        if (seats?.seated()) return [{ kind: 'stand', id: seats.id(), label: 'sysworld.isles.use_stand', fallback: 'Stand up' }];
        const s = atBerthStop();
        return s ? [{ kind: 'board', id: at.id, label: 'sysworld.visit.board', fallback: 'Board', x: s.x, z: s.z }] : [];
      }
      if (mode === 'choose') return [{ kind: 'board', id: 'stay', label: 'sysworld.visit.stay', fallback: 'Not now' }];
      return [];
    },
    // Reduced motion came on: a ride finishes at its berth, a stroll on an island goes on.
    reduce() {
      if (mode === 'boarding') goTo(from.id);
      else if (mode === 'mooring') goTo(goal.id);
      else if (mode === 'boat') {
        let best = harbour, far = Infinity;
        for (const b of BERTHS) { const d = Math.hypot(b.x - state.x, b.z - state.z); if (d < far) { far = d; best = b; } }
        goTo(best.id);
      }
    },
    ear: () => ear,
    boatState: () => state,
    dispose() {
      if (gone) return;
      leave();
      gone = true;
      stopBoard?.();
    },
  };
}
