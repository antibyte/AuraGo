// The phone booth at the quay (sysworld-furnishing.js BOOTH_PLACE): the way in and out, door, receiver, keys, light
// and little screen.
//
// createBooth({group, load, addStop, traffic, onSound, reduced}) -> {start(), setTier(tier), setDoor(open), door(),
//   setReceiver(lifted), view(), update(dt, night), dispose()}
//   load(id, lod) resolves an upright plan-space kit copy. The stop has kind 'booth' and no `screen`: using it reports
//   onStop, the phone then calls city.setBooth(true), which shuts the door, lifts the receiver and holds the view at
//   view() (world pose {position, quaternion: [x,y,z,w]} inside the booth). door() is the openness 0..1 the sound
//   zones read. setReceiver(true) starts the way in (door opens, the view steps through it, door shuts, receiver
//   rises), setReceiver(false) the way out.
// The call is shown from SysWorld.boothLine, which sysworld-phone.js sets right before city.setBooth(true):
//   {state: 'dial'|'ring'|'talk'|'fail'|'end', dialled, key, since, until, lookX, lookY, voice() 0..1, lifted}
//   The booth keeps the object it found when the receiver was lifted, and sets `lifted` once it is at the ear.
import * as THREE from 'three';
import { standPoint } from './sysworld-land.js';
import { markUpright } from './sysworld-land-view.js';
import { BOOTH_PLACE } from './sysworld-furnishing.js';
import { groundHeight } from './sysworld-exploration.js';

// Seconds of the way in (step to inside: the glide; shut: the door; lift to up: the receiver) and out (down, close).
export const TIMES = Object.freeze({ step: .4, inside: 1.15, shut: 1.05, lift: 1.5, up: 2.1, down: .45, close: 2.8 });
// The visitor's eye and what it looks at, in the design's own metres (door at +z, the telephone on the back wall).
const EYE = [0, 1.7, .45], OUTSIDE = [0, 1.72, 1.15], TARGET = [-.01, 1.40, -.37];
export const LOOK = Object.freeze({ yaw: .8, up: .3, down: .42 });
const DOOR_SWING = -1.75, DOOR_SPEED = 2.6, HALF = .6, HEIGHT = 2.9;
// Where the visitor uses it (plan metres): just in front of the door.
export const BOOTH_STOP = Object.freeze({ x: BOOTH_PLACE.x + Math.sin(BOOTH_PLACE.angle) * 1.1, z: BOOTH_PLACE.z + Math.cos(BOOTH_PLACE.angle) * 1.1, range: 1.45 });
// The lifted handset is held to the right ear; its lower end lies where the lifted cord ends.
const CORD_END = [.17, 1.3, .1], CORD_AT = [0, -.15, -.005];
const DIGITS = '123456789*0#';
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = v => { const p = clamp01(v); return p * p * (3 - 2 * p); };
const lodOf = tier => tier === 'low' ? 2 : tier === 'medium' ? 1 : 0;

export function createBooth({ group, load, addStop, traffic, onSound, reduced }) {
  let tier = 'high', started = false, disposed = false, generation = 0, model = null, removeStop = null;
  let inUse = false, leaving = false, clock = 0, line = null, doorWanted = false, open = 0;
  let lift = 0, warm = 0, pulse = 0, yaw = 0, pitch = 0;
  let shutDone = false, liftDone = false, hangDone = true, closeDone = true;
  const floor = groundHeight(BOOTH_PLACE.x, BOOTH_PLACE.z);
  const stepping = () => !!reduced?.();

  // --- fixed points in world metres -------------------------------------------------------------------------------
  const cos = Math.cos(BOOTH_PLACE.angle), sin = Math.sin(BOOTH_PLACE.angle);
  // A design point as it stands in the world.
  const world = ([x, y, z]) => standPoint(BOOTH_PLACE.x + x * cos + z * sin, floor + y, BOOTH_PLACE.z - x * sin + z * cos, BOOTH_PLACE.x, BOOTH_PLACE.z);
  const inner = world(EYE), outer = world(OUTSIDE), aim = world(TARGET), ear = world([0, 1.4, 0]);
  const heading = Math.atan2(-(aim.x - inner.x), -(aim.z - inner.z));
  const tilt = Math.atan2(aim.y - inner.y, Math.hypot(aim.x - inner.x, aim.z - inner.z));
  const pose = { position: { x: 0, y: 0, z: 0 }, quaternion: [0, 0, 0, 1] };
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), turn = new THREE.Quaternion();

  const lifted = new THREE.Quaternion().setFromEuler(new THREE.Euler(.6, -.7, -.38));
  const raised = new THREE.Vector3(...CORD_AT).applyQuaternion(lifted).negate().add(new THREE.Vector3(...CORD_END));
  const still = new THREE.Quaternion();
  const sound = kind => onSound?.(kind, ear.x, ear.y, ear.z);

  function canvasTexture(width, height, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    draw?.(context);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { canvas, context, texture };
  }

  // Lamp light inside: a soft additive sheet under the lamp, and one before the telephone that multiplies what lies
  // behind it, so that keys and letters grow brighter in the dark instead of disappearing in a haze.
  function makeGlow(texture, width, height, y, z, flat) {
    const material = new THREE.MeshBasicMaterial({ map: texture, color: 0xffb868, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, toneMapped: false, fog: false });
    if (flat) { material.blending = THREE.AdditiveBlending; material.opacity = 0; }
    else { material.blending = THREE.CustomBlending; material.blendSrc = THREE.DstColorFactor; material.blendDst = THREE.OneFactor;
      material.blendSrcAlpha = THREE.ZeroFactor; material.blendDstAlpha = THREE.OneFactor; }
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height, 4, 4), material);
    if (flat) mesh.geometry.rotateX(Math.PI / 2);
    mesh.position.set(0, y, z);
    mesh.renderOrder = 3;
    mesh.visible = false;
    return mesh;
  }

  // The twelve keys are one mesh per material; each key knows its own vertices so that one can be pushed in.
  function findKeys(node, owned) {
    if (!node) return null;
    const keys = [];
    for (let i = 0; i < 12; i++) keys.push([]);
    node.traverse(mesh => {
      if (!mesh.isMesh) return;
      // Its own copy of the vertices, outside the draw batches (they keep a copy) and without a shadow of its own.
      mesh.geometry = mesh.geometry.clone(); owned.push(mesh.geometry);
      mesh.renderOrder = 1; mesh.castShadow = false;
      const position = mesh.geometry.getAttribute('position'), found = keys.map(() => []);
      for (let v = 0; v < position.count; v++) {
        const x = position.getX(v) + node.position.x, y = position.getY(v) + node.position.y, z = position.getZ(v) + node.position.z;
        for (let i = 0; i < 12; i++) {
          // The key bed leans back: rows are measured along it.
          const k = .8 - .205 * Math.floor(i / 3), cx = -.022 + .046 * (i % 3), cy = 1.24 + .22 * k, cz = -.315 - .06 * k;
          if (Math.abs(x - cx) < .0225 && Math.abs((y - cy) * .965 - (z - cz) * .263) < .0232) { found[i].push(v); break; }
        }
      }
      found.forEach((list, i) => { if (list.length) keys[i].push({ position, list: Uint32Array.from(list) }); });
    });
    return keys;
  }
  function pushKey(index, depth) {
    const parts = model.keys?.[index] || [];
    for (let p = 0; p < parts.length; p++) {
      const { position, list } = parts[p];
      for (let i = 0; i < list.length; i++) {
        const v = list[i];
        position.setY(v, position.getY(v) - .263 * depth);
        position.setZ(v, position.getZ(v) - .965 * depth);
      }
      position.needsUpdate = true;
    }
  }
  function pressKey(digit) {
    if (!model || model.pressed === digit) return;
    if (model.pressed) pushKey(DIGITS.indexOf(model.pressed), -.006);
    model.pressed = digit && DIGITS.includes(digit) ? digit : '';
    if (model.pressed) pushKey(DIGITS.indexOf(model.pressed), .006);
  }

  // --- the little screen ------------------------------------------------------------------------------------------
  function handset(c, x, y, size, colour) {
    c.save(); c.translate(x, y); c.rotate(-.6); c.strokeStyle = colour; c.fillStyle = colour; c.lineCap = 'round';
    c.lineWidth = size * .2; c.beginPath(); c.arc(0, size * .55, size * .75, Math.PI * 1.22, Math.PI * 1.78); c.stroke();
    for (const side of [-1, 1]) { c.beginPath(); c.ellipse(side * size * .55, size * .06, size * .2, size * .16, side * .5, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }
  function drawScreen(c, state, text, level, beat) {
    const amber = '#ffcf7d', dim = '#5d7f80';
    c.fillStyle = '#06171a'; c.fillRect(0, 0, 320, 200);
    c.strokeStyle = 'rgba(255,207,125,.22)'; c.lineWidth = 2; c.strokeRect(10, 10, 300, 180);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (state === 'talk') {
      c.fillStyle = amber; c.font = '600 68px ui-monospace, Consolas, monospace'; c.fillText(text, 160, 74);
      for (let i = 0; i < 17; i++) {
        const shape = .35 + .65 * Math.abs(Math.sin(i * 1.7 + beat * .9)), h = 6 + 56 * level * shape * (1 - Math.abs(i - 8) / 11);
        c.fillStyle = level > .03 ? amber : dim; c.fillRect(30 + i * 15.5, 148 - h / 2, 9, h);
      }
    } else if (state === 'dial') {
      handset(c, 160, 62, 56, amber);
      c.fillStyle = amber; c.font = '600 54px ui-monospace, Consolas, monospace'; c.fillText(text || '_', 160, 144);
    } else if (state === 'ring') {
      handset(c, 160, 76, 72, amber);
      for (let i = 0; i < 3; i++) { c.fillStyle = beat === i ? amber : dim; c.beginPath(); c.arc(128 + i * 32, 150, 8, 0, Math.PI * 2); c.fill(); }
    } else if (state === 'fail' || state === 'end') {
      handset(c, 160, 84, 72, dim);
      c.strokeStyle = '#ff8a70'; c.lineWidth = 9; c.lineCap = 'round'; c.beginPath(); c.moveTo(108, 44); c.lineTo(212, 132); c.stroke();
      c.fillStyle = dim; c.font = '600 34px ui-monospace, Consolas, monospace'; c.fillText(text || '- - -', 160, 160);
    } else {
      handset(c, 160, 96, 88, dim);
    }
  }
  const clockText = seconds => String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  // Redrawn only when what it shows changes.
  function updateScreen(level) {
    const screen = model.screen;
    if (!screen) return;
    const state = inUse && line ? line.state : 'idle', now = performance.now();
    const seconds = (state === 'talk' || state === 'end') && line.since ? Math.max(0, Math.floor(((line.until || now) - line.since) / 1000)) : -1;
    const step = state === 'talk' ? Math.round(level * 24) : 0;
    const beat = state === 'ring' ? Math.floor(now / 330) % 3 : step ? Math.floor(now / 90) % 64 : 0;
    const dialled = state === 'dial' ? line.dialled : '';
    if (state === screen.state && seconds === screen.seconds && step === screen.step && beat === screen.beat && dialled === screen.dialled) return;
    screen.state = state; screen.seconds = seconds; screen.step = step; screen.beat = beat; screen.dialled = dialled;
    drawScreen(screen.context, state, seconds >= 0 ? clockText(seconds) : dialled, step / 24, beat);
    screen.texture.needsUpdate = true;
  }

  // --- loading ----------------------------------------------------------------------------------------------------
  function release(gone) {
    if (!gone) return;
    gone.root.removeFromParent();
    for (const item of gone.owned) item.dispose();
  }
  function build(root) {
    const part = name => root.getObjectByName(name);
    const owned = [];
    root.position.set(BOOTH_PLACE.x, floor, BOOTH_PLACE.z);
    root.rotation.y = BOOTH_PLACE.angle;
    let screen = null;
    const panel = part('screen');
    if (panel) {
      const picture = canvasTexture(320, 200);
      picture.texture.flipY = false;   // the model's uv runs from the top, as glTF does
      // drawn after the lamp light on the telephone: the display shines by itself
      const material = new THREE.MeshBasicMaterial({ map: picture.texture, toneMapped: false, transparent: true });
      panel.traverse(n => { if (n.isMesh) { n.material = material; n.renderOrder = 4; n.castShadow = false; } });
      owned.push(material, picture.texture);
      screen = { ...picture, state: '', seconds: -1, step: 0, beat: 0, dialled: '' };
    }
    const spot = canvasTexture(64, 64, c => {
      const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, '#fff'); g.addColorStop(.5, '#b4b4b4'); g.addColorStop(1, '#000');
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    });
    owned.push(spot.texture);
    const wall = makeGlow(spot.texture, .84, 1.1, 1.38, -.24, false), ceiling = makeGlow(spot.texture, .95, .95, 2.18, 0, true);
    for (const mesh of [wall, ceiling]) { root.add(mesh); owned.push(mesh.geometry, mesh.material); }
    const keys = findKeys(part('keys'), owned);
    markUpright(root);
    const receiver = part('receiver');
    return { root, owned, screen, wall, ceiling, receiver, rest: receiver ? receiver.position.clone() : new THREE.Vector3(),
      doors: [part('door'), part('door-glass')].filter(Boolean), cordRest: part('cord-rest'), cordUp: part('cord-up'),
      keys, pressed: '' };
  }
  function fetchModel() {
    const own = ++generation;
    void load('phone-booth', lodOf(tier)).then(root => {
      if (disposed || own !== generation) return;
      const next = build(root);
      release(model);
      model = next;
      group.add(model.root);
      place();
      removeStop ||= addStop?.({ kind: 'booth', id: 'booth', x: BOOTH_STOP.x, z: BOOTH_STOP.z, range: BOOTH_STOP.range, world: false }) || null;
    }).catch(error => console.warn('[SystemWorld] phone booth not loaded: ' + (error?.message || error)));
  }

  // Door, receiver and cord as they are now.
  function place() {
    if (!model) return;
    const swing = DOOR_SWING * smooth(open);
    for (let i = 0; i < model.doors.length; i++) model.doors[i].rotation.y = swing;
    const e = smooth(lift), arc = Math.sin(Math.PI * e);
    if (model.receiver) {
      model.receiver.position.lerpVectors(model.rest, raised, e);
      model.receiver.position.y += .04 * arc; model.receiver.position.z += .09 * arc;
      model.receiver.quaternion.slerpQuaternions(still, lifted, e);
    }
    if (model.cordRest) model.cordRest.visible = lift < .5;
    if (model.cordUp) model.cordUp.visible = lift >= .5;
  }

  function enter() {
    inUse = true; leaving = false; clock = 0; yaw = pitch = 0;
    shutDone = liftDone = hangDone = false; closeDone = true;
    line = globalThis.SysWorld?.boothLine || null;
  }
  function leave() {
    if (!inUse) return;
    inUse = false; leaving = true; clock = 0; closeDone = false;
    // Left before the hand reached the receiver: nothing is put back.
    hangDone = !liftDone;
    pressKey('');
    sound('booth-door');
  }

  function update(dt, dark) {
    if (disposed) return;
    const night = clamp01(dark || 0), quiet = stepping(), step = Math.min(.1, Math.max(0, dt || 0));
    let target = doorWanted ? 1 : 0;
    if (inUse) {
      clock = quiet ? Math.max(clock, TIMES.up) : clock + step;
      target = clock < TIMES.shut ? 1 : 0;
      if (!shutDone && clock >= TIMES.shut) { shutDone = true; sound('booth-door'); }
      if (!liftDone && clock >= TIMES.lift) { liftDone = true; sound('phone-lift'); }
      lift = quiet ? 1 : clamp01((clock - TIMES.lift) / (TIMES.up - TIMES.lift));
      if (line && lift >= 1) line.lifted = true;
    } else {
      if (leaving) {
        clock = quiet ? TIMES.close : clock + step;
        // The visitor has stepped out: the door falls shut behind them.
        if (!closeDone && clock >= TIMES.close) { closeDone = true; leaving = false; doorWanted = false; target = 0; if (!quiet) sound('booth-door'); }
      }
      lift = quiet ? 0 : clamp01(lift - step / TIMES.down);
      if (!hangDone && lift <= 0) { hangDone = true; sound('phone-hang'); }
    }
    open = quiet ? target : clamp01(open + Math.max(-DOOR_SPEED * step, Math.min(DOOR_SPEED * step, target - open)));
    if (!model) return;
    place();

    // The view turns after the pointer with a soft lag.
    const follow = quiet ? 1 : 1 - Math.exp(-step * 12);
    const wantYaw = inUse && line ? Math.max(-LOOK.yaw, Math.min(LOOK.yaw, line.lookX || 0)) : 0;
    const wantPitch = inUse && line ? Math.max(-LOOK.down, Math.min(LOOK.up, line.lookY || 0)) : 0;
    yaw += (wantYaw - yaw) * follow; pitch += (wantPitch - pitch) * follow;

    pressKey(inUse && line?.state === 'dial' ? line.key : '');

    const level = inUse && line?.state === 'talk' && line.voice ? clamp01(line.voice()) : 0;
    // The lamp swells with the voice and settles slowly; with reduced motion it stays calm.
    const beat = quiet ? 0 : level;
    pulse += (beat - pulse) * (quiet ? 1 : 1 - Math.exp(-step * (beat > pulse ? 14 : 4)));
    warm = quiet ? (inUse ? 1 : 0) : clamp01(warm + (inUse ? step / 1.6 : -step / .8));
    const wall = warm * (.25 + 5 * night + (.5 + .6 * night) * pulse);
    const ceiling = .2 * night + warm * (.12 + .06 * night + .34 * pulse);
    model.wall.material.color.set(0xffb868).multiplyScalar(wall); model.wall.visible = wall > .004;
    model.ceiling.material.opacity = ceiling; model.ceiling.visible = ceiling > .004;
    updateScreen(level);
  }

  function view() {
    if (!inUse || !model) return null;
    // Through the door: first to the spot in front of it, then in.
    const e = stepping() ? 1 : smooth((clock - TIMES.step) / (TIMES.inside - TIMES.step));
    pose.position.x = outer.x + (inner.x - outer.x) * e;
    pose.position.y = outer.y + (inner.y - outer.y) * e;
    pose.position.z = outer.z + (inner.z - outer.z) * e;
    turn.setFromEuler(euler.set(tilt + pitch, heading + yaw, 0)).toArray(pose.quaternion);
    return pose;
  }

  return {
    start() {
      if (started || disposed) return;
      started = true;
      traffic?.solid?.('phone-booth:walls', { owner: 'phone-booth', x: BOOTH_PLACE.x, z: BOOTH_PLACE.z, heading: BOOTH_PLACE.angle,
        min: [-HALF, 0, -HALF], max: [HALF, HEIGHT, HALF] });
      fetchModel();
    },
    setTier(value) {
      const changed = lodOf(value) !== lodOf(tier);
      tier = value;
      if (changed && started && !disposed) fetchModel();
    },
    setDoor(value) { doorWanted = !!value; },
    door: () => open,
    setReceiver(value) { if (disposed) return; if (!value) leave(); else if (!inUse) enter(); },
    view,
    update,
    dispose() {
      if (disposed) return;
      disposed = true; inUse = false; open = 0; line = null;
      removeStop?.(); removeStop = null;
      traffic?.removeOwner?.('phone-booth');
      release(model); model = null;
    },
  };
}
