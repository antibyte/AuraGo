// The race boat and its two cameras: feel (planing, speeds, stopping, turning, air), safety (shore, jetties, docking),
// determinism across caller frame rates and an allocation-free step. Real height field and real swell.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createVoyage, jettyBoxes, voyageLimits as L } from '../ui/js/desktop/apps/sysworld-voyage.js';
import { createBoatCamera, boatCameraLimits as C } from '../ui/js/desktop/apps/sysworld-boat-camera.js';
import { createSeaHeight } from '../ui/js/desktop/apps/sysworld-sea-waves.js';
import { heightGrid } from '../ui/js/desktop/apps/sysworld-terrain-cliffs.js';
import { BERTHS, ISLES, JETTIES } from '../ui/js/desktop/apps/sysworld-isles.js';

const island = new URL('../ui/3d/system-world/island/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('terrain.json', island))), bin = readFileSync(new URL('height.bin', island));
const field = heightGrid(meta, new Uint16Array(bin.buffer, bin.byteOffset, bin.length / 2));
const ground = (x, z) => field.sample(field.data, x, z), deep = () => -20, calm = () => 0;
const swell = createSeaHeight({ sample: () => ({ height: -30, exposure: 1 }) }, 8);
const open = { current: 1e9, radius: 2e9 }, DEG = 180 / Math.PI;
const make = (o = {}) => createVoyage({ ground: deep, sea: calm, bounds: open, ...o });
// A driver: keeps the boat's own time and calls `each` after every frame.
function driver(boat, hz = 60) {
  let t = 0;
  return (seconds, input, each) => {
    for (let i = 0, n = Math.round(seconds * hz); i < n; i++) {
      t += 1 / hz;
      const s = boat.advance(1 / hz, t, input);
      if (each && each(s, (i + 1) / hz, t) === false) break;
    }
    return boat.state;
  };
}
const go = { forward: 1, turn: 0 }, fast = { forward: 1, turn: 0, boost: true }, idle = { forward: 0, turn: 0 };
const PX = [3.9, 1.7, 1.7, -.9, -.9, -3.6, -3.6], PZ = [0, .95, -.95, 1.1, -1.1, .95, -.95];
const shallowest = (s, g = ground) => Math.min(...PX.map((px, i) => -g(s.x + Math.cos(s.heading) * px + Math.sin(s.heading) * PZ[i], s.z - Math.sin(s.heading) * px + Math.cos(s.heading) * PZ[i])));
// Least distance of the keel line to a box (negative inside).
function keelGap(s, box) {
  const c = Math.cos(box.heading), n = Math.sin(box.heading);
  let least = Infinity;
  for (let i = 0; i <= 60; i++) {
    const a = -L.hullHalf + i / 60 * 2 * L.hullHalf, dx = s.x + Math.cos(s.heading) * a - box.x, dz = s.z - Math.sin(s.heading) * a - box.z;
    const qa = Math.abs(dx * c - dz * n) - box.length / 2, qb = Math.abs(dx * n + dz * c) - box.width / 2;
    least = Math.min(least, qa > 0 || qb > 0 ? Math.hypot(Math.max(qa, 0), Math.max(qb, 0)) : Math.max(qa, qb));
  }
  return least;
}
const jetties = jettyBoxes(), report = {};

// --- feel ------------------------------------------------------------------------------------------------------------
{
  for (const [name, input, planeBy, top] of [['cruise', go, 3.5, L.cruise], ['boost', fast, 2.5, L.full]]) {
    const boat = make(), run = driver(boat);
    boat.place({ x: 0, z: 0, heading: 0 });
    let plane = 0, humpPitch = 0;
    run(20, input, (s, t) => { if (!plane && s.speed > 9) plane = t; humpPitch = Math.max(humpPitch, s.pitch); });
    assert(plane > .8 && plane < planeBy, `${name}: planes after ${plane} s`);
    assert(Math.abs(boat.state.speed - top) < .3, `${name}: top speed ${boat.state.speed}`);
    assert(humpPitch * DEG > 6 && humpPitch * DEG < 9, `${name}: hump pitch ${humpPitch * DEG}`);
    assert(boat.state.pitch * DEG > 2.3 && boat.state.pitch * DEG < 3.8, `${name}: planing pitch ${boat.state.pitch * DEG}`);
    let stop = 0;
    run(10, idle, (s, t) => { if (!stop && Math.abs(s.speed) < .5) stop = t; });
    if (input.boost) assert(stop > 3.5 && stop < 5.6, `stops from full speed in ${stop} s`);
    assert(boat.state.speed === 0 && boat.state.revs < .01, 'comes to rest');
    report[name] = { plane, stop };
  }
  const boat = make(), run = driver(boat);
  boat.place({ x: 0, z: 0, heading: 0 });
  run(.35, go); const half = boat.state.revs; run(.6, go);
  assert(half > .2 && half < .55 && Math.abs(boat.state.revs - L.cruiseRevs) < .01, 'throttle has inertia');
  boat.place({ x: 0, z: 0, heading: 0 });
  run(8, { forward: -1, turn: 0 });
  assert(Math.abs(boat.state.speed + L.reverse) < .2, `reverse ${boat.state.speed}`);
  boat.place({ x: 0, z: 0, heading: 0 });
  run(5, { forward: 0, turn: 1 });
  assert(boat.state.heading < -.5 && boat.state.heading > -1.4 && Math.hypot(boat.state.x, boat.state.z) < .01, `turns on the wash at rest: ${boat.state.heading}`);
}
for (const [input, lo, hi, leanLo] of [[go, 19, 30, 11], [fast, 45, 65, 21]]) {
  const boat = make(), run = driver(boat);
  boat.place({ x: 0, z: 0, heading: 0 });
  run(15, input);
  const before = boat.state.speed;
  run(3, { ...input, turn: 1 });
  const h0 = boat.state.heading;
  run(1, { ...input, turn: 1 });
  const s = boat.state, turned = Math.atan2(Math.sin(s.heading - h0), Math.cos(s.heading - h0)), speed = Math.hypot(s.vx, s.vz), radius = speed / -turned;
  assert(radius > lo && radius < hi, `radius at ${before.toFixed(0)} m/s: ${radius}`);
  assert(s.roll * DEG > leanLo && s.roll * DEG <= 24.3, `banks into the turn: ${s.roll * DEG}`);
  assert(s.slip < -1 && s.slip > -5, `the stern slides outward: ${s.slip}`);
  assert(speed < before * .97 && speed > before * .8, `a hard turn costs speed: ${before} -> ${speed}`);
  assert(s.wash.left > s.wash.right, 'the outer side throws the water');
  report['turn' + before.toFixed(0)] = { radius: +radius.toFixed(1), bank: +(s.roll * DEG).toFixed(1) };
}
// --- the swell -------------------------------------------------------------------------------------------------------
{
  const ride = (input, heading) => {
    const boat = make({ sea: swell }), run = driver(boat, 120);
    boat.place({ x: 0, z: 0, heading });
    run(10, input);
    let air = 0, n = 0, cur = 0, longest = 0, slams = 0, low = 9, high = -9;
    run(60, input, (s, t, now) => {
      n++; if (s.airborne) { air++; longest = Math.max(longest, ++cur / 120); } else cur = 0;
      if (s.slam) { slams++; assert(s.slam > 0 && s.slam <= 1); }
      if (n % 4 === 0) { const d = s.y - swell(s.x, s.z, now); low = Math.min(low, d); high = Math.max(high, d); }
    });
    return { air: air / n, longest, slams, low, high };
  };
  for (const [name, heading] of [['head', Math.PI + .4], ['following', .4]]) {
    const q = ride(fast, heading), slow = ride(go, heading);
    assert(q.air > .05 && q.air < .25, `${name}: airtime at full speed ${q.air}`);
    assert(q.longest > .2 && q.longest < .75, `${name}: longest jump ${q.longest} s`);
    assert(q.slams > 10 && q.slams < 70, `${name}: slams per minute ${q.slams}`);
    assert(slow.air < .03, `${name}: cruising stays in the water: ${slow.air}`);
    assert(Math.min(q.low, slow.low) > -.45 && q.high < 1.4, `${name}: freeboard ${q.low} ${slow.low} height ${q.high}`);
    report[name] = { air: +q.air.toFixed(3), longest: +q.longest.toFixed(2), slams: q.slams };
  }
}
// --- ten minutes at rest ---------------------------------------------------------------------------------------------
{
  const boat = make({ sea: swell }), run = driver(boat, 30);
  boat.place({ x: 10, z: 20, heading: 1 });
  const minutes = [];
  for (let m = 0; m < 10; m++) {
    let y = 0, pitch = 0, roll = 0, was = boat.state.y;
    run(60, idle, s => { y = Math.max(y, Math.abs(s.y - was) * 30); was = s.y; pitch = Math.max(pitch, Math.abs(s.pitch)); roll = Math.max(roll, Math.abs(s.roll)); });
    minutes.push({ y, pitch, roll });
  }
  const s = boat.state;
  assert(Math.hypot(s.x - 10, s.z - 20) < 1e-9 && s.heading === 1, 'the swell does not move the boat');
  for (const m of minutes) assert(m.y < .8 && m.pitch < .09 && m.roll < .12, `gentle at rest: ${JSON.stringify(m)}`);
  assert(minutes[9].y < minutes[0].y * 1.3 && minutes[9].roll < minutes[0].roll * 1.3, 'no energy gain');
  const still = make(), rest = driver(still);
  still.place({ x: 0, z: 0, heading: 0 });
  rest(20, idle);
  assert(Math.abs(still.state.y) < 1e-3 && Math.abs(still.state.pitch) < 1e-3, 'on a flat sea it lies still at the waterline');
  // one long frame is clamped, nothing explodes
  boat.advance(30, 1000, go);
  assert(Math.hypot(boat.state.x - 10, boat.state.z - 20) < .1 && Number.isFinite(boat.state.y) && Math.abs(boat.state.pitch) < .3, 'a dt spike is clamped');
}
// --- the same boat for every caller ----------------------------------------------------------------------------------
{
  const at = hz => {
    const boat = make({ sea: swell }), run = driver(boat, hz);
    boat.place({ x: 0, z: 0, heading: .3 });
    return { ...run(10, { forward: 1, turn: .4, boost: true }) };
  };
  const a = at(30), b = at(60), c = at(144);
  for (const other of [b, c]) {
    assert(Math.hypot(a.x - other.x, a.y - other.y, a.z - other.z) < .02, `frame rate: ${Math.hypot(a.x - other.x, a.z - other.z)}`);
    assert(Math.abs(a.heading - other.heading) < .002 && Math.abs(a.roll - other.roll) < .002);
  }
}
// --- open sea --------------------------------------------------------------------------------------------------------
{
  const boat = createVoyage({ ground: deep, sea: calm }), run = driver(boat);
  boat.place({ x: 450, z: 0, heading: 0 });
  let far = 0, told = 0, jump = 0, px = 450, pz = 0;
  run(60, fast, s => { far = Math.max(far, Math.hypot(s.x, s.z)); told = Math.max(told, s.current); jump = Math.max(jump, Math.hypot(s.x - px, s.z - pz)); px = s.x; pz = s.z; });
  assert(far > 530 && far <= 620.5, `current turns the boat at ${far}`);
  assert(told > .5 && jump < .7, 'the current is told and nothing teleports');
  boat.place({ x: 560, z: 0, heading: 0 });
  run(1, idle); const h = boat.state.heading;
  run(1, { forward: 1, turn: 1 });
  assert(Math.abs(boat.state.heading - h) > .15, 'the driver keeps partial control in the current');
}
// --- jetties, buoys --------------------------------------------------------------------------------------------------
{
  const box = jetties[1];
  let closest = Infinity, hits = 0;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2, boat = make({ boxes: [box] }), run = driver(boat);
    // aim at a point of the jetty so that the run-up reaches full speed
    const tx = box.x + Math.cos(box.heading) * (i % 3 - 1) * 4, tz = box.z - Math.sin(box.heading) * (i % 3 - 1) * 4;
    boat.place({ x: tx - Math.cos(a) * 190, z: tz + Math.sin(a) * 190, heading: a });
    const side = s => Math.sign((s.x - box.x) * Math.sin(box.heading) + (s.z - box.z) * Math.cos(box.heading));
    let top = 0, gap = Infinity, was = null, crossed = false;
    run(11, fast, s => {
      top = Math.max(top, s.speed);
      const g = keelGap(s, box); gap = Math.min(gap, g);
      const along = (s.x - box.x) * Math.cos(box.heading) - (s.z - box.z) * Math.sin(box.heading);
      if (was !== null && side(s) !== was && Math.abs(along) < box.length / 2) crossed = true;
      was = side(s);
      if (s.aground) hits++;
    });
    assert(top > 30, `run-up ${i}: ${top}`);
    assert(gap > .8 && !crossed, `jetty from direction ${i}: gap ${gap}, crossed ${crossed}`);
    closest = Math.min(closest, gap);
  }
  assert(closest < 1.3 && hits > 8, 'the jetty is really hit');
  const buoy = { x: 40, z: .5, r: .6 }, circles = [buoy], boat = make({ circles: () => circles }), run = driver(boat);
  boat.place({ x: -150, z: 0, heading: 0 });
  let least = Infinity;
  run(12, fast, s => {
    const a = Math.max(-L.hullHalf, Math.min(L.hullHalf, (buoy.x - s.x) * Math.cos(s.heading) - (buoy.z - s.z) * Math.sin(s.heading)));
    least = Math.min(least, Math.hypot(s.x + Math.cos(s.heading) * a - buoy.x, s.z - Math.sin(s.heading) * a - buoy.z));
  });
  assert(least > 1.5 && boat.state.x > 45, `slides off a buoy: ${least}, ${boat.state.x}`);
  report.jettyGap = +closest.toFixed(2);
}
// --- the shore -------------------------------------------------------------------------------------------------------
{
  const afloat = (x, z, h) => shallowest({ x, z, heading: h }) > 1.5;
  const places = [];
  for (const isle of ISLES) for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + .2;
    for (let r = isle.reach - 8; r < isle.reach + 40; r += 2) {
      const x = isle.centre[0] + Math.cos(a) * r, z = isle.centre[1] + Math.sin(a) * r, h = Math.atan2(Math.sin(a), -Math.cos(a));
      if (afloat(x, z, h)) { places.push({ x, z, heading: h }); break; }
    }
  }
  // and along the island's own south and east shores
  for (let i = 0; places.length < 44 && i < 60; i++) {
    const a = .1 + i * .17, h = Math.atan2(Math.sin(a), -Math.cos(a));
    for (let r = 60; r < 200; r += 2) { const x = Math.cos(a) * r, z = Math.sin(a) * r; if (afloat(x, z, h) && ground(x - Math.cos(a) * 14, z - Math.sin(a) * 14) > -1) { places.push({ x, z, heading: h }); break; } }
  }
  let grounded = 0, worst = Infinity, slowest = 0;
  for (const [n, p] of places.entries()) {
    const stuck = () => {
      const boat = createVoyage({ ground, sea: calm, bounds: open }), run = driver(boat);
      boat.place(p);
      let aground = false;
      run(14, go, s => { worst = Math.min(worst, shallowest(s)); if (s.aground) aground = true; return !aground; });
      run(1.5, { forward: 1, turn: n % 3 - 1 }, s => { worst = Math.min(worst, shallowest(s)); });
      return { boat, run, aground };
    };
    let free = false, seen = false;
    for (const forward of [-1, 1]) {
      const { boat, run, aground } = stuck();
      seen ||= aground;
      const x = boat.state.x, z = boat.state.z;
      let time = 0;
      run(3, { forward, turn: 0 }, (s, t) => { worst = Math.min(worst, shallowest(s)); if (!time && Math.hypot(s.x - x, s.z - z) > 2.5) time = t; });
      if (time) { free = true; slowest = Math.max(slowest, time); break; }
    }
    if (seen) grounded++;
    assert(free, `stuck at shore place ${n}: ${JSON.stringify(p)}`);
  }
  assert(places.length >= 40 && grounded >= 30, `shore places ${places.length}, grounded ${grounded}`);
  assert(worst > .25, `the hull never stands on land: shallowest ${worst}`);
  report.shore = { places: places.length, grounded, shallowest: +worst.toFixed(2), slowest: +slowest.toFixed(2) };
}
// --- berths ----------------------------------------------------------------------------------------------------------
{
  let docked = 0, gap = Infinity, quickest = 0, longest = 0, farSide = 0, keel = Infinity;
  for (const berth of BERTHS) {
    const j = JETTIES.findIndex(q => q.id === berth.id), box = jetties[j] || null;
    const boat = createVoyage({ ground, sea: calm, boxes: jetties, bounds: open });
    const run = driver(boat), wanted = 16, poses = [];
    for (let i = 0; i < 96 && poses.length < wanted; i++) {
      const a = i * 2.399963, r = 6 + (i % 5) * 3, pose = { x: berth.x + Math.cos(a) * r, z: berth.z + Math.sin(a) * r, heading: (i * 1.3) % (Math.PI * 2) - Math.PI };
      if (shallowest(pose) > .9 && (!box || keelGap(pose, box) > 1.3)) poses.push(pose);
    }
    assert(poses.length >= 12, `${berth.id}: approach poses ${poses.length}`);
    for (const [n, pose] of poses.entries()) {
      boat.place(pose);
      if (n % 2) run(.5, go);
      if (box && (boat.state.x - box.x) * Math.sin(box.heading) + (boat.state.z - box.z) * Math.cos(box.heading) > 0) farSide++;
      if (boat.near()?.id !== berth.id) { assert(Math.hypot(boat.state.x - berth.x, boat.state.z - berth.z) > L.nearRange || Math.hypot(boat.state.vx, boat.state.vz) >= L.nearSpeed || boat.near()); }
      boat.moor(berth);
      let px = boat.state.x, pz = boat.state.z, took = 0, last = 0;
      run(10, go, (s, t) => {
        quickest = Math.max(quickest, Math.hypot(s.x - px, s.z - pz) * 60); px = s.x; pz = s.z;
        if (box) gap = Math.min(gap, keelGap(s, box));
        const deep = shallowest(s); if (deep < keel) keel = deep;
        assert(s.mooring >= last - 1e-9); last = s.mooring;
        if (!took && s.moored) { took = t; assert(Math.hypot(s.x - berth.x, s.z - berth.z) < .02 && Math.abs(Math.atan2(Math.sin(s.heading - berth.heading), Math.cos(s.heading - berth.heading))) < .005, `${berth.id} ${n}: ends on the berth pose`); }
      });
      longest = Math.max(longest, took);
      assert(took > L.moorTime - .1 && took < 9.2 && boat.state.moored === berth.id && boat.state.mooring === 1, `${berth.id} ${n}: docks in ${took} s`);
      assert(boat.near() === null);
      docked++;
    }
    // the fenders: it works on the swell, on the water side, and stays where it is
    let out = 0;
    run(20, go, s => { out = Math.max(out, Math.hypot(s.x - berth.x, s.z - berth.z)); if (box) gap = Math.min(gap, keelGap(s, box)); });
    assert(out > .02 && out < .07, `${berth.id}: rubs ${out}`);
    // casting off: clear of the fenders first, the bow turned to the open water, then handed over under way
    boat.cast();
    assert(boat.state.moored === null && boat.near() === null, `${berth.id}: nothing to moor at while casting off`);
    let vx = 0, vz = 0, jolt = 0;
    const smooth = s => { jolt = Math.max(jolt, Math.hypot(s.vx - vx, s.vz - vz) * 60); vx = s.vx; vz = s.vz; if (box) gap = Math.min(gap, keelGap(s, box)); assert(!s.aground, `${berth.id}: aground while leaving`); };
    run(L.castTime + .05, go, smooth);
    assert(boat.near()?.id === berth.id && boat.state.speed > 3, `${berth.id}: under way after casting off`);
    const swung = Math.abs(Math.atan2(Math.sin(boat.state.heading - berth.heading), Math.cos(boat.state.heading - berth.heading)));
    assert(Math.abs(swung - berth.swing) < .06, `${berth.id}: the bow swings ${swung}`);
    run(4, go, smooth);
    assert(jolt < 14, `${berth.id}: casts off without a jolt: ${jolt} m/s2`);
    assert(Math.hypot(boat.state.x - berth.x, boat.state.z - berth.z) > 20, `${berth.id}: W drives away`);
    // straight on out of the harbour there is nothing but water
    if (berth.swing) {
      run(4, go, s => assert(!s.aground && shallowest(s) > 1, `${berth.id}: straight on is open water`));
      const ox = berth.turn.x - berth.x, oz = berth.turn.z - berth.z, away = ((boat.state.x - berth.x) * ox + (boat.state.z - berth.z) * oz) / Math.hypot(ox, oz);
      assert(away > 45, `${berth.id}: straight on leads out to sea: ${away} m`);
    }
    boat.settle(berth); boat.cast(-1);
    run(L.castTime, { forward: -1, turn: 0 }, smooth);
    assert(boat.state.speed < -1.5, `${berth.id}: S backs away ${boat.state.speed}`);
    boat.settle(berth);
    assert(boat.state.moored === berth.id && boat.state.x === berth.x && boat.state.z === berth.z && boat.state.speed === 0);
  }
  assert(docked >= 16 * 3 && farSide > 5, `dockings ${docked}, from beyond the jetty ${farSide}`);
  assert(gap > 1.2, `docking never touches the jetty: ${gap}`);
  assert(quickest < 10, `docking stays smooth: ${quickest} m/s`);
  report.docking = { docked, farSide, keel: +keel.toFixed(2), longest: +longest.toFixed(1), gap: +gap.toFixed(2), quickest: +quickest.toFixed(1) };
}
// --- the cameras -----------------------------------------------------------------------------------------------------
const forward = q => ({ x: -2 * (q[0] * q[2] + q[3] * q[1]), y: -2 * (q[1] * q[2] - q[3] * q[0]), z: -(1 - 2 * (q[0] * q[0] + q[1] * q[1])) });
const rollOf = q => Math.atan2(2 * (q[0] * q[1] + q[3] * q[2]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]));
{
  const boat = make({ sea: swell }), run = driver(boat), cam = createBoatCamera();
  const env = { ground: deep, sea: swell, t: 0, reduced: false };
  boat.place({ x: 0, z: 0, heading: 0 });
  let pose;
  const shoot = (input, seconds, each) => run(seconds, input, (s, t, now) => { env.t = now; pose = cam.step(1 / 60, s, env); each?.(s, pose, t); });
  const dist = (s, p) => Math.hypot(p.position.x - s.x, p.position.z - s.z);
  shoot(idle, 3);
  const s = boat.state;
  assert(Math.abs(dist(s, pose) - C.back) < .3 && Math.abs(pose.position.y - s.y - C.deck - C.above) < .3 && pose.fov === C.fov, `chase at rest ${dist(s, pose)} ${pose.position.y}`);
  assert(forward(pose.quaternion).x > .9, 'looks over the bow');
  let pulled = 0;
  shoot(fast, 3, (q, p) => { pulled = Math.max(pulled, dist(q, p)); });
  assert(pulled > C.back + .6 && pulled < C.back + C.swing + .5, `acceleration leaves the camera behind: ${pulled}`);
  let was = null, jitter = 0, roll = 0;
  shoot(fast, 20, (q, p) => {
    const pitch = Math.asin(forward(p.quaternion).y);
    if (was !== null) jitter = Math.max(jitter, Math.abs(pitch - was)); was = pitch;
    roll = Math.max(roll, Math.abs(rollOf(p.quaternion)) - C.horizon * Math.abs(q.roll));
    assert(p.position.y >= swell(p.position.x, p.position.z, env.t) + C.floor - 1e-6);
  });
  assert(Math.abs(pose.fov - C.fovFast) < .3, `field of view at speed ${pose.fov}`);
  assert(jitter * DEG < .25, `no pitch jitter: ${jitter * DEG} degrees per frame`);
  assert(roll < .01, `horizon calm: ${roll}`);
  let swung = 0;
  shoot({ ...fast, turn: 1 }, 2.5, (q, p) => {
    // to starboard of the keel line is positive; in a right turn the camera swings out to port
    swung = Math.min(swung, (p.position.x - q.x) * Math.sin(q.heading) + (p.position.z - q.z) * Math.cos(q.heading));
    assert(Math.abs(rollOf(p.quaternion)) <= .2 * Math.abs(q.roll) + .01);
  });
  assert(swung < -1, `the turn swings the camera out: ${swung}`);
  shoot(fast, 3);
  const side = q => (pose.position.x - q.x) * Math.sin(q.heading) + (pose.position.z - q.z) * Math.cos(q.heading);
  cam.look(-300, 0); shoot(fast, 1);
  const looked = Math.abs(side(boat.state));
  assert(looked > 6, `mouse look turns round the boat: ${looked}`);
  shoot(fast, 4);
  assert(Math.abs(side(boat.state)) < .8, `the look returns by itself: ${side(boat.state)}`);
  // to the helm: 0.6 s, without a jump
  assert(cam.toggle() === 'helm');
  let last = dist(boat.state, pose), steps = 0, blend = 0;
  shoot(fast, 1, (q, p) => { const d = dist(q, p); if (Math.abs(d - last) > .02) { blend++; steps = Math.max(steps, Math.abs(d - last)); } last = d; });
  assert(blend > 30 && blend < 42 && steps < .5, `view blend ${blend} frames, ${steps} m`);
  const q = boat.state, rel = { x: (pose.position.x - q.x) * Math.cos(q.heading) - (pose.position.z - q.z) * Math.sin(q.heading), z: (pose.position.x - q.x) * Math.sin(q.heading) + (pose.position.z - q.z) * Math.cos(q.heading), y: pose.position.y - q.y };
  assert(Math.abs(rel.x - C.eyeX) < .2 && Math.abs(rel.z - C.eyeZ) < .6 && Math.abs(rel.y - C.eyeY) < .2 && pose.view === 'helm', `driver's seat ${JSON.stringify(rel)}`);
  // the three dials (model pivot .721/.563/.36, radius .08) stay inside the lower edge of the picture at rest
  cam.look(0, 0); shoot(idle, 8);
  const dial = Math.atan2(pose.position.y - boat.state.y - .50, .721 - C.eyeX), down = -Math.asin(forward(pose.quaternion).y);
  assert(dial - down < pose.fov / 2 / DEG, `the dials are in view: ${(dial - down) * DEG} of ${pose.fov / 2}`);
  shoot({ ...fast, turn: 1 }, 3);
  const f = forward(pose.quaternion), h = boat.state.heading;
  assert(f.x * Math.sin(h) + f.z * Math.cos(h) > .05, 'looks slightly into the turn');
  assert(Math.abs(rollOf(pose.quaternion) + C.helmTake * boat.state.roll) < .03, 'the head takes 45 percent of the roll');
  const eye = () => pose.position.y - boat.state.y;
  const level = eye();
  cam.step(1 / 60, { ...boat.state, slam: 1 }, env); pose = cam.step(1 / 60, boat.state, env);
  assert(eye() < level - .005, 'a slam dips the head');
  env.reduced = true; shoot({ ...fast, turn: 1 }, 2);
  assert(Math.abs(rollOf(pose.quaternion)) < 1e-6 && pose.fov === C.helmFov, 'reduced motion: level and one lens');
  cam.toggle(); shoot(fast, 2);
  assert(Math.abs(rollOf(pose.quaternion)) < 1e-6 && pose.fov === C.fov);
  assert(Math.abs(Math.hypot(...pose.quaternion) - 1) < 1e-9);
}
{
  // a hill behind the boat: the camera rises over it and never enters it
  const hill = (x, z) => x < -5 && x > -16 ? 6 : -10, cam = createBoatCamera(), state = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, vx: 0, vz: 0, rudder: 0, slam: 0 };
  let pose;
  for (let i = 0; i < 120; i++) pose = cam.step(1 / 60, state, { ground: hill });
  assert(pose.position.y >= hill(pose.position.x, pose.position.z) + C.floor - 1e-6 && pose.position.y > 6.5, `over the rise ${pose.position.y}`);
}
// --- the step allocates nothing --------------------------------------------------------------------------------------
for (const [file, names] of [['sysworld-voyage.js', 1], ['sysworld-isle-walk.js', 1], ['sysworld-boat-camera.js', 1]]) {
  const text = readFileSync(new URL('../ui/js/desktop/apps/' + file, import.meta.url), 'utf8');
  const hot = text.slice(text.indexOf('// ---- step'), text.indexOf('// ---- end of step')).replace(/\/\/.*$/gm, '');
  assert(hot.length > 1000, `${file}: step region`);
  for (const pattern of [/(=|\(|,|return|\?|:)\s*\{\s*[\w'"]+\s*[:,}]/, /(=|\(|,|return|\?|:)\s*\[/, /\bnew\s/, /\.\.\./, /\.(map|filter|slice|concat|split|forEach|reduce)\(/, /Object\.(keys|values|entries|assign)/])
    assert(!pattern.test(hot), `${file}: allocation in the step: ${hot.match(pattern)?.[0]}`);
}
console.log('voyage and boat camera ok', JSON.stringify(report));
