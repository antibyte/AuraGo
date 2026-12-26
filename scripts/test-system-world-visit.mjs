// The world visit: every transition of its event table with stand-in boat, walk and camera, then the real ones on the
// real island: the camera never passes through hull, jetty or quay and never jumps, and the quay keeps the boat's
// berth clear.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBoatSound, engineMix } from '../ui/js/desktop/apps/sysworld-boat-sound.js';
import { createFakeAudio } from './system-world-audio-fake.mjs';
import { createVisit, visitTimes as T, mooredBoxes, turbineCircle, MOORED } from '../ui/js/desktop/apps/sysworld-visit.js';
import { BERTHS, JETTIES, HARBOUR_PLAN, DECK_Y } from '../ui/js/desktop/apps/sysworld-isles.js';
import { heightGrid } from '../ui/js/desktop/apps/sysworld-terrain-cliffs.js';
import { mapPoint, toWorld, landHeight } from '../ui/js/desktop/apps/sysworld-land.js';

const DT = 1 / 60;
const berthOf = id => BERTHS.find(b => b.id === id);

// ---- stand-ins ----
function fakes() {
  const state = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, vx: 0, vz: 0, rudder: 0, revs: 0, thrust: 0,
    current: 0, slam: 0, moored: null, mooring: 0 };
  const calls = { cast: 0, moor: [], settle: [] };
  let goal = null, wait = 0, near = null;
  const voyage = {
    state,
    settle(b) { goal = null; calls.settle.push(b.id); Object.assign(state, { x: b.x, z: b.z, heading: b.heading, speed: 0, moored: b.id }); },
    advance(dt, t, input) {
      if (goal && (wait -= dt) <= 0) { this.settle(goal); calls.settle.pop(); }
      else if (!goal && !state.moored && input) state.speed = input.forward * 10;
      return state;
    },
    near: () => near,
    moor(b) { goal = b; wait = 1; state.moored = null; calls.moor.push(b.id); },
    cast() { calls.cast++; state.moored = null; },
    offer(b) { near = b; },
  };
  let at = { x: 0, y: 2.27, z: 0 };
  const walk = {
    enter(p) { at = { x: p.x, y: 2.27, z: p.z, bob: 0 }; return at; },
    step(dt, input) { at.x -= Math.sin(input.yaw) * input.forward * dt * 2.6; at.z -= Math.cos(input.yaw) * input.forward * dt * 2.6; return at; },
  };
  let view = 'chase';
  const boatCamera = {
    step: (dt, s) => ({ position: { x: s.x - 9, y: 3.5, z: s.z }, quaternion: [0, 0, 0, 1], fov: 50 }),
    view: () => view, toggle() { view = view === 'chase' ? 'helm' : 'chase'; return view; }, look() {}, reset() {},
  };
  return { voyage, walk, boatCamera, calls };
}

function make({ reduced = false } = {}) {
  const f = fakes();
  const log = { changes: [], sounds: [], stops: [], removed: 0 };
  const quay = BERTHS[0].step;
  const rig = { camera: { position: { x: quay.x, y: quay.y + 2, z: quay.z }, quaternion: { x: 0, y: 0, z: 0, w: 1 } } };
  const flags = { reduced };
  const visit = createVisit({
    rig, ground: () => -5, sea: () => 0, reduced: () => flags.reduced,
    addStop: s => { log.stops.push(s); return () => { log.removed++; }; },
    onChange: v => log.changes.push(v), onSound: k => log.sounds.push(k), ...f,
  });
  let t = 0, pose = null;
  const run = (seconds, keys = new Set(), each) => {
    for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
      t += DT;
      pose = visit.advance(DT, t, keys);
      if (pose) {
        for (const v of [pose.position.x, pose.position.y, pose.position.z, ...pose.quaternion]) assert.ok(Number.isFinite(v), 'finite pose');
      } else assert.ok(!visit.active(), 'an active visit always hands out a picture');
      if (each) each(pose);
    }
    return pose;
  };
  return { visit, run, log, rig, flags, ...f, pose: () => pose };
}
const keys = (...k) => new Set(k);
const states = log => log.changes.map(c => c.state).filter((s, i, a) => s !== a[i - 1]);
const same = (a, b, eps = .02) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < eps;

const quayEye = (() => {
  const [x, z] = HARBOUR_PLAN.step;
  return mapPoint({ x, y: 2.4, z }, { x: 0, y: 0, z: 0 });
})();

// Gets a visit into each of its states.
const into = {
  off: () => make(),
  boarding: () => { const m = make(); m.log.stops[0].start(); m.run(.5); return m; },
  tied: () => { const m = make(); m.visit.board(); m.run(T.board + .1); return m; },
  boat: () => { const m = into.tied(); m.run(.5, keys('KeyW')); return m; },
  docking: () => { const m = into.boat(); m.voyage.offer(berthOf('palms')); m.visit.interact(); m.run(.2); return m; },
  ashore: () => { const m = into.docking(); m.run(1.3); return m; },
  island: () => { const m = make(); m.visit.goTo('palms'); m.run(.1); return m; },
  choose: () => { const m = make({ reduced: true }); m.visit.board(); m.run(.1); return m; },
  arriving: () => { const m = make(); m.visit.goTo('harbour'); return m; },
};

// ---- the quay stop ----
{
  const m = make();
  const [stop] = m.log.stops;
  assert.equal(m.log.stops.length, 1);
  assert.deepEqual([stop.kind, stop.world, stop.label], ['board', false, 'sysworld.visit.board']);
  assert.ok(Math.hypot(stop.x - HARBOUR_PLAN.step[0], stop.z - HARBOUR_PLAN.step[1]) < stop.range, 'the step is within the stop');
  assert.equal(m.visit.state, 'off');
  assert.equal(m.run(.2), null);
  assert.ok(m.log.sounds.includes('boat-near'), 'sounds are fetched near the boat');
  m.rig.camera.position.x += 200; m.log.sounds.length = 0; m.run(3);
  assert.equal(m.log.sounds.length, 0, 'and not from far away');
  m.visit.dispose(); assert.equal(m.log.removed, 1); m.visit.board(); assert.equal(m.visit.state, 'off');
}

// ---- boarding, riding, docking, walking, boarding again, home ----
{
  const m = make();
  m.log.stops[0].start();
  assert.equal(m.visit.state, 'boarding');
  let first = null, previous = null, most = 0;
  // keys held while boarding do nothing; they are let go before the visitor sits
  const watched = p => {
    if (!first) first = { ...p.position };
    if (previous && m.visit.state === 'boarding') most = Math.max(most, Math.hypot(p.position.x - previous.x, p.position.y - previous.y, p.position.z - previous.z));
    previous = { ...p.position };
  };
  m.run(T.board - .1, keys('KeyW', 'KeyE'), watched);
  assert.equal(m.calls.cast, 0);
  m.run(.15, keys(), watched);
  assert.ok(same(first, m.rig.camera.position, .05), 'the movement starts at the picture as it is');
  assert.ok(most < .6, 'no jump while boarding: ' + most);
  assert.equal(m.visit.state, 'boat');
  assert.equal(m.log.sounds.filter(k => k === 'boat-start').length, 1);
  assert.equal(m.voyage.state.engine, true); assert.equal(m.voyage.state.aboard, true);
  // still tied: E steps out again
  assert.deepEqual(m.visit.candidates().map(c => c.fallback), ['Step ashore']);
  assert.equal(m.log.changes.at(-1).hint, true);
  m.run(.5, keys('KeyW'));
  assert.equal(m.calls.cast, 1, 'the throttle casts off');
  assert.equal(m.log.changes.at(-1).hint, false, 'the first key ends the hint');
  assert.equal(m.log.changes.at(-1).speed, 36);
  assert.deepEqual(m.visit.candidates(), []);
  m.visit.interact(); assert.equal(m.visit.state, 'boat', 'E without a berth does nothing');
  m.visit.toggleView(); assert.equal(m.visit.view(), 'helm'); m.run(.1); assert.equal(m.voyage.state.helm, 1); m.visit.toggleView();
  m.voyage.state.current = .5; m.run(.1); assert.equal(m.log.changes.at(-1).current, true); m.voyage.state.current = 0;
  const ear = m.visit.ear(); assert.ok(Math.hypot(ear.x - m.voyage.state.x, ear.z - m.voyage.state.z) < .01, 'the ears are on the boat');
  m.voyage.offer(berthOf('palms'));
  assert.deepEqual(m.visit.candidates().map(c => [c.kind, c.fallback, c.id]), [['moor', 'Dock', 'palms']]);
  m.visit.interact();
  assert.equal(m.visit.state, 'mooring'); assert.deepEqual(m.calls.moor, ['palms']);
  m.run(1 + T.ashore + .2);
  assert.equal(m.visit.state, 'island');
  assert.equal(m.log.sounds.filter(k => k === 'boat-moor').length, 1);
  assert.equal(m.voyage.state.engine, false); assert.equal(m.voyage.state.aboard, false);
  const step = berthOf('palms').step;
  assert.ok(same(m.pose().position, { x: step.x, y: 2.27, z: step.z }), 'ashore on the step');
  assert.equal(m.log.changes.at(-1).state, 'island'); assert.equal(m.log.changes.at(-1).id, 'palms');
  // walking away from the berth takes the prompt with it
  assert.deepEqual(m.visit.candidates().map(c => [c.kind, c.fallback]), [['board', 'Board']]);
  m.run(2.5, keys('KeyW'));
  assert.deepEqual(m.visit.candidates(), []);
  m.visit.interact(); assert.equal(m.visit.state, 'island', 'no boarding from across the island');
  m.run(2.5, keys('KeyS'));
  m.rig.camera.position = { ...m.pose().position };
  m.visit.interact(); assert.equal(m.visit.state, 'boarding');
  m.run(T.board + .1); assert.equal(m.visit.state, 'boat');
  assert.equal(m.log.changes.at(-1).hint, false, 'the hint comes once');
  m.run(.3, keys('KeyW'));
  m.voyage.offer(berthOf('harbour')); m.visit.interact();
  m.run(1 + T.ashore - .05);
  let lastPose = null;
  m.run(.2, keys(), p => { if (p) lastPose = { ...p.position }; });
  assert.equal(m.visit.state, 'off');
  assert.ok(same(lastPose, quayEye), 'the last picture is the eye of the city camera on the step');
  assert.deepEqual(states(m.log), ['boarding', 'boat', 'mooring', 'island', 'boarding', 'boat', 'mooring', 'off']);
}

// ---- stepping out without having cast off ----
{
  const m = into.tied();
  m.visit.interact(); assert.equal(m.visit.state, 'mooring');
  m.run(T.ashore + .1); assert.equal(m.visit.state, 'off'); assert.equal(m.calls.moor.length, 0);
}

// ---- leave from every state, with and without a cut ----
for (const [name, get] of Object.entries(into)) for (const cut of [true, false]) {
  const m = get();
  m.visit.leave({ cut });
  assert.equal(m.visit.state, 'off', 'leave from ' + name);
  assert.equal(m.visit.active(), false);
  assert.equal(m.voyage.state.moored, 'harbour', 'the boat waits at the quay after leaving from ' + name);
  assert.equal(m.voyage.state.engine, false); assert.equal(m.voyage.state.aboard, false);
  if (m.log.changes.length) assert.equal(m.log.changes.at(-1).state, 'off');
  assert.equal(m.run(.1), null);
  m.visit.board(); assert.ok(m.visit.active(), 'and can be boarded again after ' + name);
}

// ---- reduced motion comes on in every state ----
for (const [name, get] of Object.entries(into)) {
  const m = get(), before = m.visit.state;
  m.flags.reduced = true;
  m.visit.reduce();
  m.run(.3);
  const want = { off: 'off', boarding: 'off', tied: 'off', boat: 'off', docking: 'island', ashore: 'island', island: 'island', choose: 'choose', arriving: 'off' }[name];
  if (name === 'boat') assert.ok(['off', 'island'].includes(m.visit.state), 'the nearest berth');
  else assert.equal(m.visit.state, want, 'reduce in ' + name + ' (was ' + before + ')');
}

// ---- reduced motion: the list instead of the ride ----
{
  const m = into.choose();
  assert.equal(m.visit.state, 'choose');
  assert.deepEqual(m.visit.candidates().map(c => c.fallback), ['Not now']);
  m.visit.interact(); assert.equal(m.visit.state, 'off', 'E says no');
  m.visit.board(); m.visit.goTo('light');
  const p = m.run(DT);
  assert.equal(m.visit.state, 'island'); assert.ok(p.cut, 'the list leads there with a cut');
  m.visit.board(); assert.equal(m.visit.state, 'choose');
  m.visit.interact(); assert.equal(m.visit.state, 'island', 'E keeps the visitor on the island');
}

// ---- goTo every berth, from the city and from within ----
for (const from of ['off', 'boat', 'island']) for (const b of BERTHS) {
  const m = into[from]();
  m.visit.goTo(b.id);
  const p = m.run(DT);
  assert.ok(p && p.cut, 'goTo is a cut');
  if (b.id === 'harbour') {
    assert.ok(same(p.position, quayEye));
    m.run(T.arrive + .1);
    assert.equal(m.visit.state, 'off');
    assert.equal(m.log.changes.at(-1)?.state ?? 'off', 'off');
  } else {
    assert.equal(m.visit.state, 'island');
    assert.ok(same(p.position, { x: b.step.x, y: 2.27, z: b.step.z }), 'on the step of ' + b.id);
  }
  assert.equal(m.voyage.state.moored, b.id, 'the boat came along to ' + b.id);
}
{ const m = make(); m.visit.goTo('nowhere'); assert.equal(m.visit.state, 'off'); }

// ---- time stands still without time ----
{
  const m = into.boarding();
  const before = { ...m.pose().position };
  m.visit.advance(0, 9, keys('KeyW'));
  assert.ok(same(m.visit.advance(0, 9, keys()).position, before, 1e-9));
}

// ==== the real boat, walk and camera on the real island ====
const island = new URL('../ui/3d/system-world/island/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('terrain.json', island))), bin = readFileSync(new URL('height.bin', island));
const field = heightGrid(meta, new Uint16Array(bin.buffer, bin.byteOffset, bin.length / 2));
const ground = (x, z) => field.sample(field.data, x, z);

// The quay: the craft moored there leave the berth and its turning place free.
{
  const manifest = JSON.parse(readFileSync(new URL('kit/manifest.json', island)));
  for (const [id, [length, beam]] of Object.entries(MOORED)) {
    const { min, max } = manifest.assets.find(a => a.id === id).lods[0].bounds;
    assert.ok(Math.abs(max[0] - min[0] - length) < .1 && Math.abs(max[2] - min[2] - beam) < .1, 'size of ' + id);
  }
  const boxes = mooredBoxes(), turbine = turbineCircle();
  assert.equal(boxes.length, 5);
  const quay = berthOf('harbour');
  for (const [name, place] of [['berth', quay], ['turn', quay.turn]]) {
    for (let a = -4.8; a <= 4.8; a += .4) for (let s = -1.3; s <= 1.3; s += .65) {
      const x = place.x + Math.cos(quay.heading) * a + Math.sin(quay.heading) * s;
      const z = place.z - Math.sin(quay.heading) * a + Math.cos(quay.heading) * s;
      for (const box of boxes) {
        const dx = x - box.x, dz = z - box.z, c = Math.cos(box.heading), n = Math.sin(box.heading);
        assert.ok(Math.abs(dx * c - dz * n) > box.length / 2 + .2 || Math.abs(dx * n + dz * c) > box.width / 2 + .2, name + ' clear of the moored craft');
      }
      assert.ok(Math.hypot(x - turbine.x, z - turbine.z) > turbine.r + .5, name + ' clear of the turbine');
    }
  }
}

function real() {
  const rig = { camera: { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } } };
  const sounds = [];
  const visit = createVisit({ rig, ground, sea: () => 0, onSound: k => sounds.push(k) });
  let t = 0;
  return { visit, rig, sounds, step: (k = new Set()) => visit.advance(DT, t += DT, k) };
}
// What a camera may never be in: the hull up to the windscreen (but for the cockpit), the jetty, the quay.
function clear(p, state, berth, note) {
  const dx = p.x - state.x, dz = p.z - state.z, h = state.heading;
  const along = dx * Math.cos(h) - dz * Math.sin(h), across = dx * Math.sin(h) + dz * Math.cos(h);
  if (Math.abs(across) < 1.3 && along > -4.4 && along < 4.7) {
    const cockpit = along > -1.9 && along < .45 && Math.abs(across) < .85;
    assert.ok(p.y - state.y > (cockpit ? 1.15 : 1.4), note + ': in the hull at ' + along.toFixed(2) + ' ' + across.toFixed(2) + ' ' + (p.y - state.y).toFixed(2));
  }
  for (const j of JETTIES) {
    const u = (p.x - j.x) * j.ox + (p.z - j.z) * j.oz, v = -(p.x - j.x) * j.oz + (p.z - j.z) * j.ox;
    if (u > -1 && u < j.length + .2 && Math.abs(v) < 1.3) assert.ok(p.y > DECK_Y + 1.2, note + ': in the jetty, height ' + p.y.toFixed(2));
  }
  if (berth.id === 'harbour') {
    const edge = toWorld(HARBOUR_PLAN.boat[0], 81);
    if (p.z < edge.z && Math.abs(p.x - edge.x) < 12) assert.ok(p.y > landHeight(29, 79) + .8, note + ': in the quay, height ' + p.y.toFixed(2));
  }
  assert.ok(p.y > ground(p.x, p.z) + .5 && p.y > .5, note + ': in the ground or the sea');
}
function watch(m, seconds, berth, note, limit, k = new Set()) {
  let previous = null, turn = null, most = 0, spun = 0;
  for (let i = 0, n = Math.round(seconds / DT); i < n; i++) {
    const p = m.step(k);
    if (!p) break;
    clear(p.position, m.visit.boatState(), berth, note);
    if (previous) {
      most = Math.max(most, Math.hypot(p.position.x - previous.x, p.position.y - previous.y, p.position.z - previous.z));
      spun = Math.max(spun, 2 * Math.acos(Math.min(1, Math.abs(p.quaternion.reduce((s, v, i) => s + v * turn[i], 0)))));
    }
    previous = { ...p.position }; turn = [...p.quaternion];
    assert.ok(Math.abs(p.quaternion.reduce((s, v) => s + v * v, 0) - 1) < 1e-6);
  }
  assert.ok(most < limit, note + ': camera jumps ' + most.toFixed(2) + ' m in one frame');
  assert.ok(spun < .16, note + ': camera snaps ' + spun.toFixed(3) + ' rad in one frame');
  return previous;
}
const eyeAt = (m, b) => {
  const eye = b.id === 'harbour' ? quayEye : { x: b.step.x, y: DECK_Y + 1.68, z: b.step.z };
  m.rig.camera.position = { x: eye.x, y: eye.y, z: eye.z };
  const half = b.step.yaw / 2;
  m.rig.camera.quaternion = { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
  return eye;
};

for (const b of BERTHS) for (const view of ['chase', 'helm']) {
  const m = real();
  if (b.id !== 'harbour') { m.visit.goTo(b.id); m.step(); }
  // the chosen view is remembered from ride to ride
  if (view === 'helm') { const chosen = m.visit.view(); if (chosen !== 'helm') { m.visit.board(); m.visit.toggleView(); m.visit.leave(); if (b.id !== 'harbour') { m.visit.goTo(b.id); m.step(); } } }
  const eye = eyeAt(m, b);
  m.visit.board();
  assert.equal(m.visit.view(), view);
  watch(m, T.board + .02, b, b.id + ' boarding ' + view, .6);
  assert.equal(m.visit.state, 'boat', b.id);
  // and straight out again
  m.visit.interact();
  const end = watch(m, T.ashore + .1, b, b.id + ' ashore ' + view, .6);
  assert.equal(m.visit.state, b.id === 'harbour' ? 'off' : 'island');
  assert.ok(same(end, eye, .06), b.id + ': standing at the step again, off by ' + Math.hypot(end.x - eye.x, end.y - eye.y, end.z - eye.z).toFixed(3));
}

// Out and in again on the water: drive off, turn back, dock, step ashore.
for (const id of ['harbour', 'light', 'palms', 'bank', 'ruin']) {
  const b = berthOf(id), m = real();
  if (id !== 'harbour') { m.visit.goTo(id); m.step(); }
  eyeAt(m, b); m.visit.board();
  for (let i = 0; i < 130; i++) m.step();
  for (let i = 0; i < 90; i++) m.step(keys('KeyW'));
  for (let i = 0; i < 300 && !m.visit.candidates().length; i++) m.step();
  assert.equal(m.visit.candidates()[0]?.id, id, 'still within reach of ' + id);
  m.visit.interact();
  assert.equal(m.visit.state, 'mooring');
  watch(m, 14 + T.ashore, b, id + ' docking', .9);
  assert.equal(m.visit.state, id === 'harbour' ? 'off' : 'island', id);
  assert.ok(m.sounds.includes('boat-moor'));
}

// ---- the boat's sound: on demand, crossfaded at equal power, silent within 0.8 s ----
{
  for (let r = 0; r <= 1; r += .01) assert.ok(Math.abs(engineMix(r).reduce((sum, w) => sum + w * w, 0) - 1) < 1e-9, 'equal power at ' + r);
  const fake = createFakeAudio(), { context } = fake, loaded = [], out = fake.node('gain'), send = fake.node('gain');
  const sound = createBoatSound(context, { out, send, random: () => .5, load: async file => { loaded.push(file); return new ArrayBuffer(8); } });
  const settle = () => new Promise(done => setTimeout(done, 0));
  const playing = () => fake.nodes.filter(n => n.kind === 'source' && n.started && !n.stopped);
  const state = { x: 0, y: 0, z: 0, heading: 0, speed: 0, revs: 0, thrust: 0, airborne: false, slam: 0, aground: 0,
    engine: false, helm: 0, tick: 0, camX: -9, camY: 3, camZ: 0, camFX: 1, camFZ: 0 };
  const run = async (seconds, value = state) => {
    for (let t = 0; t < seconds; t += DT) { context.currentTime += DT; state.tick++; sound.update(value, DT); if (t < .1) await settle(); }
  };
  sound.shot('boat-near'); await run(.2, null);
  assert.equal(loaded.length, 0, 'silent and unloaded while off');
  sound.setActive(true); await run(.2, null);
  assert.equal(loaded.length, 0, 'nothing before the boat is wanted');
  sound.shot('boat-near'); await settle(); await run(.2, null);
  assert.equal(loaded.length, 10);
  assert.equal(playing().length, 0, 'announced, not started');
  sound.shot('boat-start'); await settle(); state.engine = true; await run(4.5);
  Object.assign(state, { speed: 20, revs: .9, thrust: 1, slam: .8 }); await run(1);
  assert.ok(playing().length >= 5, 'three engine loops, water and wind');
  state.slam = 0; state.helm = 1; await run(.5);
  state.engine = false; state.speed = 0; await run(.6);
  assert.ok(playing().some(n => n.loop), 'still dying at 0.6 s');
  await run(.4);
  assert.equal(playing().filter(n => n.loop).length, 0, 'silent after 0.8 s');
  state.engine = true; await run(.5);
  assert.ok(playing().filter(n => n.loop).length >= 5);
  sound.setActive(false);
  assert.equal(playing().filter(n => n.loop).length, 0);
  sound.setActive(true); await run(.3);
  sound.dispose();
  assert.equal(playing().filter(n => n.loop).length, 0);
  await run(.1);
}

console.log('system world visit: ok');
