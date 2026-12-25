// The race boat: pure and deterministic, no scene, no clock and no chance. The caller owns the ground (`ground`, metres,
// sea level 0), the water surface (`sea`), the moving round obstacles (`circles`) and the standing ones (`boxes`).
// World metres. Heading h points the bow to (cos h, -sin h); pitch > 0 lifts the bow, roll > 0 lowers starboard.
// The boat runs on its own fixed 1/120 s step and hands out poses interpolated between the last two steps.
import { BERTHS, JETTIES } from './sysworld-isles.js';

export const voyageLimits = Object.freeze({
  step: 1 / 120, maxFrame: .1, length: 9.6, beam: 2.5, mass: 2900,
  // speeds (m/s) and the engine: acceleration on offer (m/s²), how hard the throttle holds a speed, spool times (s)
  cruise: 15, full: 31, reverse: 4, pull: 5, boostPull: 7.6, reversePull: 2.6, hold: .9, spoolUp: .7, spoolDown: .45, cruiseRevs: .62,
  // drag: linear, square and the hump before the hull planes; brake: closed throttle; counter: thrust against the way
  drag: .08, drag2: .0045, hump: 1.5, humpAt: 7, humpWide: 2.6, brake: 3.7, counter: 3,
  // turning: radius = turnBase + turnGrow·u², yaw rate on the wash alone, yaw inertia, sideways grip, rudder travel
  turnBase: 14, turnGrow: .05, washTurn: .2, yawRate: 4.5, grip: 4.2, rudderRate: 3.2,
  bank: 24 * Math.PI / 180, bankAt: 14, trimHump: 7 * Math.PI / 180, trimPlane: 3 * Math.PI / 180, planeLift: .1,
  // floating: rest immersion (sets the heave period), damping ratios, the launch off crests at speed
  draft: .3, heaveDamp: .42, pitchRate: 4.5, pitchDamp: .72, rollRate: 4.4, rollDamp: .6, kick: 2, kickFrom: 17, kickTo: 29,
  shallow: .7, hullRadius: 1.25, hullHalf: 3.55, bounce: .25,
  current: 520, edge: 620, currentTurn: .48, currentDrift: 3,
  nearRange: 20, nearSpeed: 7, moorTime: 3.4, moorSpeed: 8.5, castTime: 2.6, castSpeed: 4, castAstern: 1.8,
});

const L = voyageLimits, G = 9.81, TAU = Math.PI * 2;
// Seven points of the bottom: along the bow (x) and to starboard (z).
const PX = Object.freeze([3.9, 1.7, 1.7, -.9, -.9, -3.6, -3.6]), PZ = Object.freeze([0, .95, -.95, 1.1, -1.1, .95, -.95]);
const COUNT = PX.length, MEAN_X = PX.reduce((a, b) => a + b) / COUNT;
const SPREAD_X = PX.reduce((a, x) => a + (x - MEAN_X) ** 2, 0), SPREAD_Z = PZ.reduce((a, z) => a + z * z, 0);
const YAW_ARM = 9; // square of the yaw radius of gyration: how much an off-centre push turns the hull

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);
const toward = (v, to, most) => v + clamp(to - v, -most, most);
const drag = u => L.drag * u + L.drag2 * u * u + L.hump * Math.exp(-(((u - L.humpAt) / L.humpWide) ** 2));

// The jetties as the boxes the hull must not pass: posts and fenders included.
export function jettyBoxes(half = 1.22) {
  return JETTIES.map(j => {
    const from = -.7, to = j.length, mid = (from + to) / 2;
    return { x: j.x + j.ox * mid, z: j.z + j.oz * mid, heading: Math.atan2(-j.oz, j.ox), length: to - from, width: half * 2 };
  });
}

const NOTHING = Object.freeze([]), none = () => NOTHING;

export function createVoyage({ ground, sea, circles = none, boxes = [], bounds = null, berths = BERTHS }) {
  const currentAt = bounds?.current ?? L.current, edge = bounds?.radius ?? L.edge;
  const state = {
    x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, speed: 0, vx: 0, vz: 0, rudder: 0, revs: 0, thrust: 0, slip: 0, planing: 0,
    airborne: false, slam: 0, aground: 0, current: 0, moored: null, mooring: 0, wash: { left: 0, right: 0, stern: 0 },
  };
  // The simulated boat. `heading` runs on without wrapping so that interpolation never takes the long way round.
  const s = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitchV: 0, rollV: 0, revs: 0, rudder: 0, planing: 0, airborne: false, wet: 1, slip: 0, current: 0 };
  const before = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 };
  const water = new Float64Array(COUNT), waterWas = new Float64Array(COUNT);
  let primed = false, bank = 0, spare = 0, slam = 0, aground = 0, now = 0, rounds = null;
  // Docking: a path from the boat over two points to the turning place, the speed carried in and the swing.
  let dock = null, dockTime = 0, dockPace = 1, moored = null, rubTime = 0;
  // Casting off: the berth left behind, the direction away from it, the swing of the bow and the way the boat takes on.
  let leaving = null, leaveTime = 0;
  const off = { x: 0, z: 0, far: 0, h0: 0, turn: 0, way: 1 };
  const pathX = new Float64Array(4), pathZ = new Float64Array(4), pathAt = new Float64Array(4);
  const way = { vx: 0, vz: 0, h0: 0, turn: 0, from: 0, x: 0, z: 0 };
  const contact = { depth: 0, nx: 0, nz: 0, px: 0, pz: 0 };
  let pushX = 0, pushZ = 0, pushYaw = 0;

  // ---- step: everything down to the end marker runs up to twelve times a frame and allocates nothing ----
  function remember() { before.x = s.x; before.y = s.y; before.z = s.z; before.heading = s.heading; before.pitch = s.pitch; before.roll = s.roll; }

  function float(dt, t, speed) {
    const c = Math.cos(s.heading), sn = Math.sin(s.heading), cp = s.pitch, cr = s.roll;
    const kick = 1 + L.kick * smooth(L.kickFrom, L.kickTo, speed), k = G / L.draft, damp = 2 * L.heaveDamp * Math.sqrt(k);
    let lift = 0, rise = 0, mean = 0, meanRise = 0, slopeX = 0, slopeZ = 0, wet = 0;
    for (let i = 0; i < COUNT; i++) {
      const px = PX[i], pz = PZ[i];
      const h = sea(s.x + c * px + sn * pz, s.z - sn * px + c * pz, t);
      const v = primed ? clamp((h - waterWas[i]) / dt, -4, 4) : 0;
      waterWas[i] = water[i] = h;
      mean += h; meanRise += v; slopeX += h * (px - MEAN_X); slopeZ += h * pz;
      const depth = h - (s.y - L.planeLift * s.planing + px * cp - pz * cr) + L.draft;
      if (depth > 0) { wet++; lift += k * Math.min(depth, L.draft * 2.6); rise += v; }
    }
    primed = true;
    mean /= COUNT; meanRise /= COUNT; slopeX /= SPREAD_X; slopeZ /= SPREAD_Z;
    const share = wet / COUNT;
    let ay = lift / COUNT - G;
    // The damper only acts where the hull touches: a crest met at speed throws it, the air does not hold it.
    if (wet) ay -= damp * share * (s.vy - kick * (rise / wet));
    const fallen = s.vy - meanRise;
    s.vy += ay * dt; s.y += s.vy * dt;
    const low = mean - .34 + L.planeLift * s.planing;
    if (s.y < low) { s.y = low; if (s.vy < meanRise) s.vy = meanRise; }
    if (s.y > mean + 1.6) { s.y = mean + 1.6; if (s.vy > 0) s.vy = 0; }
    const air = wet === 0 || (share < .3 && s.y - mean > .22);
    if (s.airborne && !air && fallen < -.7) slam = Math.max(slam, clamp((-fallen - .5) / 2.4, .1, 1));
    s.airborne = air; s.wet = share;
    // Attitude: the slope of the water, the trim of the speed and the lean of the turn.
    const u = speed;
    const trim = L.trimHump * smooth(1.5, 6.5, u) - (L.trimHump - L.trimPlane) * smooth(8, 13.5, u);
    const grab = .15 + .85 * share;
    const pw = L.pitchRate, rw = L.rollRate;
    s.pitchV += (pw * pw * share * (slopeX + trim - s.pitch) - 2 * L.pitchDamp * pw * grab * s.pitchV - (share ? 0 : .12)) * dt;
    s.rollV += (rw * rw * grab * (-slopeZ * share + bank - s.roll) - 2 * L.rollDamp * rw * grab * s.rollV) * dt;
    s.pitch = clamp(s.pitch + s.pitchV * dt, -.22, .3); s.roll = clamp(s.roll + s.rollV * dt, -.5, .5);
  }

  function drive(dt, forward, turn, boost) {
    const c = Math.cos(s.heading), sn = Math.sin(s.heading);
    // body frame: u along the bow, w to starboard
    let u = s.vx * c - s.vz * sn, w = s.vx * sn + s.vz * c;
    const want = forward * (boost && forward > 0 ? 1 : L.cruiseRevs);
    const rising = Math.abs(want) > Math.abs(s.revs) && want * s.revs >= 0;
    s.revs = toward(s.revs, want, dt / (rising ? L.spoolUp : L.spoolDown));
    s.rudder = toward(s.rudder, turn, L.rudderRate * dt * (Math.abs(turn) < Math.abs(s.rudder) ? 1.5 : 1));
    const grip = s.airborne ? 0 : Math.min(1, s.wet * 2);
    // engine and water along the hull
    const speed = Math.abs(u), way = u < 0 ? -1 : 1;
    let push = 0, hold = drag(speed) * grip, stopping = false;
    if (forward > .05 && u > -.6) {
      const top = forward * (boost ? L.full : L.cruise);
      const offer = (boost ? L.boostPull : L.pull) * clamp(s.revs / (boost ? 1 : L.cruiseRevs), 0, 1);
      push = clamp(drag(Math.max(u, 0)) + L.hold * (top - u), 0, offer) * grip;
    } else if (forward < -.05 && u < .6) {
      const top = forward * L.reverse;
      const offer = L.reversePull * clamp(-s.revs / L.cruiseRevs, 0, 1);
      push = -clamp(drag(Math.max(-u, 0)) + L.hold * (u - top), 0, offer) * grip;
    } else {
      stopping = true;
      const against = forward * u < 0 ? L.counter * Math.abs(forward) : 0;
      hold += (L.brake * (1 - .4 * Math.abs(s.revs)) + against) * grip;
    }
    u += push * dt;
    // drag never turns the boat round
    u = way > 0 ? (u > 0 ? Math.max(0, u - hold * dt) : u + hold * dt) : (u < 0 ? Math.min(0, u + hold * dt) : u - hold * dt);
    if (stopping && Math.abs(u) < .05) u = 0;
    // sideways: the chines grip, the stern slides a little first
    w *= Math.exp(-(L.grip * grip + .15) * dt);
    s.vx = u * c + w * sn; s.vz = -u * sn + w * c;
    s.slip = w;
    // yaw: the rudder works by way through the water and, at a crawl, by the wash of the screws
    const run = Math.abs(u), washWay = s.revs < -.05 || u < -.3 ? -1 : 1;
    const right = s.rudder * (u / (L.turnBase + L.turnGrow * u * u) + washWay * L.washTurn * (1 + .6 * Math.abs(s.revs)) * (1 - smooth(1, 7, run)));
    s.yaw += (-right * (s.airborne ? .2 : 1) - s.yaw) * (1 - Math.exp(-L.yawRate * dt));
    bank = L.bank * clamp(u * -s.yaw / L.bankAt, -1, 1);
    s.planing = smooth(6.5, 11, u);
  }

  // The current out at sea turns the bow home and, at the very edge, takes the way that leads out.
  function stream(dt) {
    const r = Math.hypot(s.x, s.z);
    s.current = smooth(currentAt, edge - 25, r);
    if (!s.current) return;
    const nx = -s.x / r, nz = -s.z / r;
    const off = wrap(Math.atan2(-nz, nx) - s.heading);
    s.heading += clamp(off * 1.4, -1, 1) * L.currentTurn * s.current * dt;
    const drift = L.currentDrift * s.current * s.current * dt;
    s.x += nx * drift; s.z += nz * drift;
    const out = -(s.vx * nx + s.vz * nz);
    if (out > 0) {
      const take = out * (1 - Math.exp(-6 * smooth(edge - 45, edge - 2, r) * dt));
      s.vx += nx * take; s.vz += nz * take;
    }
    if (r > edge) { const k = edge / r; s.x *= k; s.z *= k; }
  }

  // Collects a contact: the normal points from the obstacle to the hull, (px, pz) is the place on the keel line.
  function answer(solid) {
    const nx = contact.nx, nz = contact.nz;
    s.x += nx * contact.depth; s.z += nz * contact.depth;
    const rx = contact.px - s.x, rz = contact.pz - s.z;
    // a push off centre swings the hull, never more than a little per step
    const swing = (rz * nx - rx * nz) / (YAW_ARM + rx * rx + rz * rz);
    s.heading += clamp(swing * contact.depth * .7, -.02, .02);
    const into = s.vx * nx + s.vz * nz;
    if (into < 0) {
      const give = -into * (1 + (solid ? L.bounce : 0));
      s.vx += nx * give; s.vz += nz * give;
      // scraping along costs a little
      s.vx *= 1 - Math.min(.05, -into * .004); s.vz *= 1 - Math.min(.05, -into * .004);
      s.yaw += swing * -into * .25;
      if (-into > 1.2) aground = Math.max(aground, clamp(-into / 12, .1, 1));
    }
  }

  function circleContact(o) {
    const c = Math.cos(s.heading), sn = Math.sin(s.heading);
    const dx = o.x - s.x, dz = o.z - s.z, reach = o.r + L.hullHalf + L.hullRadius;
    if (dx * dx + dz * dz > reach * reach) return false;
    const a = clamp(dx * c - dz * sn, -L.hullHalf, L.hullHalf);
    const px = s.x + c * a, pz = s.z - sn * a, ex = px - o.x, ez = pz - o.z, d = Math.hypot(ex, ez);
    const depth = o.r + L.hullRadius - d;
    if (depth <= 0) return false;
    contact.depth = depth; contact.nx = d > 1e-6 ? ex / d : sn; contact.nz = d > 1e-6 ? ez / d : c; contact.px = px; contact.pz = pz;
    return true;
  }

  // Signed distance of a point to a box in the box's own frame.
  function boxDistance(a, b, ha, hb) {
    const qa = Math.abs(a) - ha, qb = Math.abs(b) - hb;
    return qa > 0 || qb > 0 ? Math.hypot(Math.max(qa, 0), Math.max(qb, 0)) : Math.max(qa, qb);
  }

  function boxContact(o) {
    const ha = o.length / 2, hb = o.width / 2, dx = s.x - o.x, dz = s.z - o.z, reach = Math.hypot(ha, hb) + L.hullHalf + L.hullRadius;
    if (dx * dx + dz * dz > reach * reach) return false;
    const bc = Math.cos(o.heading), bs = Math.sin(o.heading), c = Math.cos(s.heading), sn = Math.sin(s.heading);
    // the keel line in the box frame
    const a0 = dx * bc - dz * bs, b0 = dx * bs + dz * bc, da = c * bc + sn * bs, db = c * bs - sn * bc;
    // the distance to a box is convex along a line, so a narrowing search finds the nearest place
    let lo = -L.hullHalf, hi = L.hullHalf;
    for (let i = 0; i < 22; i++) {
      const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
      if (boxDistance(a0 + da * m1, b0 + db * m1, ha, hb) < boxDistance(a0 + da * m2, b0 + db * m2, ha, hb)) hi = m2; else lo = m1;
    }
    const at = (lo + hi) / 2, a = a0 + da * at, b = b0 + db * at, depth = L.hullRadius - boxDistance(a, b, ha, hb);
    if (depth <= 0) return false;
    const qa = Math.abs(a) - ha, qb = Math.abs(b) - hb;
    let na = 0, nb = 0;
    if (qa > 0 || qb > 0) {
      na = Math.sign(a) * Math.max(qa, 0); nb = Math.sign(b) * Math.max(qb, 0);
      const d = Math.hypot(na, nb); na /= d; nb /= d;
    } else {
      // the keel is inside: leave by the face on the side of the hull's middle
      if (qa > qb) na = Math.sign(a0) || 1; else nb = Math.sign(b0) || 1;
    }
    contact.depth = depth; contact.nx = na * bc + nb * bs; contact.nz = -na * bs + nb * bc; contact.px = s.x + c * at; contact.pz = s.z - sn * at;
    return true;
  }

  function solids(answering) {
    for (let pass = 0; pass < 2; pass++) {
      if (rounds) for (let i = 0; i < rounds.length; i++) if (circleContact(rounds[i])) { if (answering) answer(true); else { s.x += contact.nx * contact.depth; s.z += contact.nz * contact.depth; } }
      for (let i = 0; i < boxes.length; i++) if (boxContact(boxes[i])) { if (answering) answer(true); else { s.x += contact.nx * contact.depth; s.z += contact.nz * contact.depth; } }
    }
  }

  // Shallowest water under the seven points at a pose.
  function depthAt(x, z, heading) {
    const c = Math.cos(heading), sn = Math.sin(heading);
    let least = Infinity;
    for (let i = 0; i < COUNT; i++) least = Math.min(least, -ground(x + c * PX[i] + sn * PZ[i], z - sn * PX[i] + c * PZ[i]));
    return least;
  }

  // Sums how far the shallow ground wants the hull back, returns the shallowest water.
  function shoals() {
    const c = Math.cos(s.heading), sn = Math.sin(s.heading);
    let least = Infinity, most = 0;
    pushX = pushZ = pushYaw = 0;
    for (let i = 0; i < COUNT; i++) {
      const rx = c * PX[i] + sn * PZ[i], rz = -sn * PX[i] + c * PZ[i], x = s.x + rx, z = s.z + rz;
      const depth = -ground(x, z);
      if (depth < least) least = depth;
      if (depth >= L.shallow) continue;
      const gx = (ground(x + .8, z) - ground(x - .8, z)) / 1.6, gz = (ground(x, z + .8) - ground(x, z - .8)) / 1.6, steep = Math.hypot(gx, gz);
      if (steep < .02) continue;
      const far = Math.min(.4, (L.shallow - depth) / steep + .002), nx = -gx / steep, nz = -gz / steep;
      pushX += nx * far; pushZ += nz * far; most = Math.max(most, far);
      pushYaw += (rz * nx - rx * nz) * far / (YAW_ARM + rx * rx + rz * rz);
    }
    const size = Math.hypot(pushX, pushZ);
    if (size > 1e-9) { pushX *= most / size; pushZ *= most / size; }
    return least;
  }

  function shore(oldX, oldZ, oldHeading) {
    const inX = s.vx, inZ = s.vz;
    let least = shoals();
    if (least >= L.shallow) return;
    for (let pass = 0; pass < 3 && least < L.shallow; pass++) {
      const size = Math.hypot(pushX, pushZ);
      if (size < 1e-9) break;
      s.x += pushX; s.z += pushZ; s.heading += clamp(pushYaw, -.015, .015);
      const nx = pushX / size, nz = pushZ / size, into = s.vx * nx + s.vz * nz;
      if (into < 0) { s.vx -= nx * into * 1.1; s.vz -= nz * into * 1.1; }
      least = shoals();
    }
    // The ground takes the way off the boat.
    const hit = Math.hypot(inX - s.vx, inZ - s.vz);
    s.vx *= .985; s.vz *= .985;
    if (hit > .8 || Math.hypot(inX, inZ) > 2.5) aground = Math.max(aground, clamp(Math.max(hit, Math.hypot(inX, inZ) * .4) / 8, .1, 1));
    // Flat shoals and tight corners give no direction: go back to where the hull floated, never further up.
    if (least < L.shallow - .08) {
      const was = depthAt(oldX, oldZ, oldHeading);
      if (was > least) { s.x = oldX; s.z = oldZ; s.heading = oldHeading; s.vx *= .3; s.vz *= .3; s.yaw *= .3; }
    }
  }

  // The place `far` metres along the docking path, into way.x / way.z.
  function onPath(far) {
    let i = 1;
    while (i < 3 && far > pathAt[i]) i++;
    const span = pathAt[i] - pathAt[i - 1], k = span > 1e-6 ? clamp((far - pathAt[i - 1]) / span, 0, 1) : 1;
    way.x = pathX[i - 1] + (pathX[i] - pathX[i - 1]) * k; way.z = pathZ[i - 1] + (pathZ[i] - pathZ[i - 1]) * k;
  }

  function docking(dt) {
    dockTime = Math.min(L.moorTime, dockTime + dt * dockPace);
    const t = dockTime, whole = pathAt[3], far = whole * smooth(0, 2.85, t), slide = smooth(2, L.moorTime, t);
    // corners rounded by averaging along the path; the ends stay exact
    const round = Math.min(2.4, far, whole - far);
    let x = 0, z = 0;
    for (let i = -2; i <= 2; i++) { onPath(far + round * i); x += way.x / 5; z += way.z / 5; }
    const carry = Math.min(1, t / 1.6), glide = 1.6 * carry * (1 - carry) * (1 - carry);
    x += (dock.x - dock.turn.x) * slide + way.vx * glide; z += (dock.z - dock.turn.z) * slide + way.vz * glide;
    const ox = s.x, oz = s.z, oh = s.heading;
    s.x = x; s.z = z; s.heading = way.h0 + way.turn * smooth(way.from, 2.6, t);
    // whatever the path brushes, the hull goes round it
    if (t < L.moorTime - .5) solids(false);
    s.vx = (s.x - ox) / dt; s.vz = (s.z - oz) / dt; s.yaw = (s.heading - oh) / dt;
    s.revs = toward(s.revs, t < L.moorTime - .7 ? .22 : 0, dt / .4);
    s.rudder = toward(s.rudder, 0, L.rudderRate * dt);
    bank = 0; s.slip = 0; s.planing = 0; s.current = 0;
    if (dockTime >= L.moorTime) { moored = dock; dock = null; rubTime = 0; s.x = moored.x; s.z = moored.z; s.heading = way.h0 + way.turn; still(); }
  }

  // Moored: the swell lets the boat work gently against the fenders, always on the water side of the berth.
  function rubbing(dt) {
    rubTime += dt;
    const grow = smooth(0, 3, rubTime), give = .045 * grow * (1 - Math.cos(rubTime * 1.35)) / 2;
    const dx = moored.turn.x - moored.x, dz = moored.turn.z - moored.z, l = Math.hypot(dx, dz);
    s.x = moored.x + dx / l * give; s.z = moored.z + dz / l * give;
    s.heading = moored.heading + .004 * grow * Math.sin(rubTime * .83);
    s.revs = toward(s.revs, 0, dt / .4); bank = 0;
  }

  // Casting off: the boat slides clear of the fenders, turns its bow to the sea and is handed over under way.
  function casting(dt) {
    leaveTime = Math.min(L.castTime, leaveTime + dt);
    const t = leaveTime / L.castTime, oh = s.heading;
    s.heading = off.h0 + off.turn * smooth(.18, 1, t);
    const out = off.far * 6 * t * (1 - t) / L.castTime, on = (off.way < 0 ? -L.castAstern : L.castSpeed) * smooth(.25, 1, t);
    s.vx = off.x * out + Math.cos(s.heading) * on; s.vz = off.z * out - Math.sin(s.heading) * on;
    s.x += s.vx * dt; s.z += s.vz * dt; s.yaw = (s.heading - oh) / dt;
    if (t > .4) solids(false);
    s.revs = toward(s.revs, off.way * .34, dt / .5);
    s.rudder = toward(s.rudder, -Math.sign(off.turn) * .5 * (1 - smooth(.55, 1, t)), L.rudderRate * dt);
    bank = 0; s.slip = 0; s.planing = 0; s.current = 0;
    if (t >= 1) leaving = null;
  }

  function step(dt, forward, turn, boost) {
    remember();
    if (dock) docking(dt);
    else if (leaving) casting(dt);
    else if (moored) rubbing(dt);
    else {
      const oldX = s.x, oldZ = s.z, oldHeading = s.heading;
      drive(dt, forward, turn, boost);
      s.x += s.vx * dt; s.z += s.vz * dt; s.heading += s.yaw * dt;
      stream(dt);
      solids(true);
      shore(oldX, oldZ, oldHeading);
    }
    float(dt, now, s.vx * Math.cos(s.heading) - s.vz * Math.sin(s.heading));
  }

  function publish(k) {
    state.x = before.x + (s.x - before.x) * k; state.y = before.y + (s.y - before.y) * k; state.z = before.z + (s.z - before.z) * k;
    state.heading = wrap(before.heading + (s.heading - before.heading) * k);
    state.pitch = before.pitch + (s.pitch - before.pitch) * k; state.roll = before.roll + (s.roll - before.roll) * k;
    state.vx = s.vx; state.vz = s.vz;
    const u = s.vx * Math.cos(s.heading) - s.vz * Math.sin(s.heading);
    state.speed = u; state.rudder = s.rudder; state.revs = Math.abs(s.revs); state.thrust = s.revs; state.slip = s.slip;
    state.planing = s.planing; state.airborne = s.airborne; state.current = s.current;
    state.slam = slam; state.aground = aground;
    state.moored = moored ? moored.id : null; state.mooring = moored ? 1 : dock ? dockTime / L.moorTime : 0;
    const sheet = s.airborne ? 0 : smooth(3, 17, Math.abs(u)), side = s.slip / 4;
    // the outer side of a turn throws the most water: the hull slides towards it
    state.wash.left = clamp(sheet * (.75 - side), 0, 1); state.wash.right = clamp(sheet * (.75 + side), 0, 1);
    state.wash.stern = s.airborne ? 0 : clamp(Math.abs(s.revs) * .7 + smooth(2, 20, Math.abs(u)) * .5, 0, 1);
    return state;
  }

  function advance(dt, t, input) {
    const frame = dt > 0 ? Math.min(dt, L.maxFrame) : 0;
    const forward = input ? clamp(+input.forward || 0, -1, 1) : 0, turn = input ? clamp(+input.turn || 0, -1, 1) : 0, boost = !!(input && input.boost);
    slam = aground = 0;
    rounds = circles();
    spare += frame;
    while (spare >= L.step - 1e-9) {
      spare -= L.step;
      now = t - spare;
      step(L.step, forward, turn, boost);
    }
    return publish(clamp(spare / L.step, 0, 1));
  }
  // ---- end of step ----

  function still() { s.vx = s.vz = s.yaw = 0; }
  function put(x, z, heading) {
    s.x = x; s.z = z; s.heading = heading; still();
    s.vy = s.pitchV = s.rollV = s.pitch = s.roll = s.revs = s.rudder = s.slip = s.planing = s.current = 0;
    s.y = sea(x, z, now); s.airborne = false; s.wet = 1;
    primed = false; bank = 0; spare = 0; slam = aground = 0; dock = null; moored = null; leaving = null; rubTime = 0;
    remember(); publish(1);
  }

  return {
    state,
    advance,
    // Put the boat afloat at any pose, free to drive.
    place(pose) { put(pose.x, pose.z, pose.heading); },
    // The berth within reach, or null: nothing to offer while docking or moored.
    near() {
      if (dock || moored || leaving || Math.hypot(s.vx, s.vz) >= L.nearSpeed) return null;
      let best = null, far = L.nearRange;
      for (const b of berths) { const d = Math.hypot(b.x - s.x, b.z - s.z); if (d <= far) { far = d; best = b; } }
      return best;
    },
    // The spin docking: out to the turning place (round the jetty head if need be), swing, then slide to the fenders.
    moor(berth) {
      if (dock || moored === berth) return;
      moored = null;
      const nl = Math.hypot(berth.turn.x - berth.x, berth.turn.z - berth.z), nx = (berth.turn.x - berth.x) / nl, nz = (berth.turn.z - berth.z) / nl;
      const fx = Math.cos(berth.heading), fz = -Math.sin(berth.heading), out = nl;
      // along the berth (towards the jetty head) and away from the jetty
      const a = (s.x - berth.x) * fx + (s.z - berth.z) * fz, b = (s.x - berth.x) * nx + (s.z - berth.z) * nz;
      const point = (i, along, off) => { pathX[i] = berth.x + fx * along + nx * off; pathZ[i] = berth.z + fz * along + nz * off; };
      way.vx = s.vx; way.vz = s.vz; way.h0 = s.heading; way.turn = wrap(berth.heading - s.heading);
      pathX[0] = s.x; pathZ[0] = s.z; pathX[3] = berth.turn.x; pathZ[3] = berth.turn.z;
      if (b < -1.2 || (a > 8 && b < out - .5)) {
        // the far side of the jetty or off its head: round the head
        const head = Math.max(a, 9.4);
        point(1, head, b); point(2, head, out + .6); way.from = 1.1;
        way.vx *= .3; way.vz *= .3;
      } else if (b < out - .5) {
        // close beside the berth: out first, then swing
        const along = clamp(a, -6, 8);
        point(1, along, out + .3); point(2, along * .5, out + .3); way.from = .6;
      } else {
        point(1, a * .6, (b + out) / 2); point(2, a * .3, out + (b - out) * .25); way.from = .25;
      }
      pathAt[0] = 0;
      for (let i = 1; i < 4; i++) pathAt[i] = pathAt[i - 1] + Math.hypot(pathX[i] - pathX[i - 1], pathZ[i] - pathZ[i - 1]);
      // never carry way into the jetty
      const into = way.vx * nx + way.vz * nz;
      if (into < 0) { way.vx -= nx * into; way.vz -= nz * into; }
      // a long way round takes longer instead of flinging the boat along
      dockPace = clamp(L.moorSpeed * 2.85 / 1.5 / pathAt[3], .38, 1);
      way.vx /= dockPace; way.vz /= dockPace;
      dock = berth; dockTime = 0;
    },
    // Leave the berth, ahead or (`way` < 0) astern, or give up docking.
    cast(way = 1) {
      if (!dock && !moored) return;
      if (moored) {
        const dx = moored.turn.x - moored.x, dz = moored.turn.z - moored.z, far = Math.hypot(dx, dz), h = s.heading;
        // the bow turns to the side the open water is on
        const side = dx * Math.sin(h) + dz * Math.cos(h) > 0 ? -1 : 1;
        leaving = moored; leaveTime = 0;
        off.x = dx / far; off.z = dz / far; off.far = far; off.h0 = h; off.way = way < 0 ? -1 : 1;
        off.turn = way < 0 ? 0 : side * (moored.swing || 0);
      }
      dock = null; moored = null; still(); publish(1);
    },
    // At the berth at once.
    settle(berth) {
      put(berth.x, berth.z, berth.heading);
      moored = berth; publish(1);
    },
  };
}
