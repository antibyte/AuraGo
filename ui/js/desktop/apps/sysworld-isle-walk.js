// Walking on the four small islands: pure, on the baked ground plus the built things (jetty, temple steps, props).
// World metres, Y up, sea at 0. `yaw` is the view heading as on the street: forward = (-sin yaw, -cos yaw).
// The visitor only ever moves to places that pass canStand(), so he cannot leave the island, drop off the jetty,
// wade out or climb a rock face, and the way he came is always open.
import { ISLES, DECK_Y, DECK_HALF, isleAt } from './sysworld-isles.js';

export const walkLimits = Object.freeze({
  walk: 2.6, run: 5, ease: 7, eye: 1.68, radius: .28, wade: .35, slope: 42, step: .45, stride: .08, bob: .022,
});

const L = walkLimits, STEEP = Math.tan(L.slope * Math.PI / 180), STEEP2 = STEEP * STEEP;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
// Ways round an obstacle, tried in turn: the wished direction, then ever further to either side.
const FAN = Object.freeze([0, .26, -.26, .52, -.52, .79, -.79, 1.05, -1.05, 1.31, -1.31, 1.48, -1.48]);
// What the jetty carries (u along it, v across): two bollards on the berth side and the lantern at the head.
const onJetty = length => [[length - 7.2, -.86, .12], [length - 1.6, -.86, .12], [length - .35, .86, .12]];
// Ground under the trails, per island (see models/isles.py).
const TRAIL_KIND = Object.freeze({ light: 'stone', palms: 'plank', bank: 'sand', ruin: 'stone' });

function prepare(isle) {
  const [x, z, ax, az, segments] = isle.jetty, l = Math.hypot(ax, az), length = segments * 4;
  return { isle, x, z, ox: ax / l, oz: az / l, length, posts: onJetty(length) };
}

export function createIsleWalk({ ground, isles = ISLES }) {
  const list = isles.map(prepare);
  const out = { x: 0, y: 0, z: 0, floor: 0, moved: 0, speed: 0, bob: 0, ground: 'grass', isle: null };
  let here = list[0], x = 0, z = 0, vx = 0, vz = 0, feet = 0, stride = 0, sway = 0;
  let tryX = 0, tryZ = 0;

  // ---- step: everything down to the end marker allocates nothing ----
  // Jetty frame of a point; planks(x, z, margin) is true on the deck.
  const along = (p, px, pz) => (px - p.x) * p.ox + (pz - p.z) * p.oz;
  const across = (p, px, pz) => -(px - p.x) * p.oz + (pz - p.z) * p.ox;
  function planks(p, px, pz) {
    const u = along(p, px, pz);
    return u >= -.7 && u <= p.length && Math.abs(across(p, px, pz)) <= DECK_HALF;
  }
  // Height of the built deck here (the highest one), or -Infinity on bare ground.
  function deck(p, px, pz) {
    let high = planks(p, px, pz) ? DECK_Y : -Infinity;
    const decks = p.isle.decks;
    for (let i = 0; i < decks.length; i++) {
      const d = decks[i];
      if (d[3] > high && (px - d[0]) * (px - d[0]) + (pz - d[1]) * (pz - d[1]) <= d[2] * d[2]) high = d[3];
    }
    return high;
  }
  function surface(px, pz) { return Math.max(ground(px, pz), deck(here, px, pz)); }

  function clearOfThings(px, pz) {
    const blocks = here.isle.blocks;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i], r = b[2] + L.radius;
      if ((px - b[0]) * (px - b[0]) + (pz - b[1]) * (pz - b[1]) < r * r - 1e-9) return false;
    }
    const u = along(here, px, pz), v = across(here, px, pz), posts = here.posts;
    for (let i = 0; i < posts.length; i++) {
      const q = posts[i], r = q[2] + L.radius;
      if ((u - q[0]) * (u - q[0]) + (v - q[1]) * (v - q[1]) < r * r - 1e-9) return false;
    }
    return true;
  }

  function firm(px, pz) {
    const u = along(here, px, pz), v = Math.abs(across(here, px, pz));
    // the deck, kept a hand's width inside its posts
    if (u >= -.55 && u <= here.length - .25 && v <= DECK_HALF - .22) return true;
    const h = ground(px, pz);
    // out over the water there is only the deck: its edge holds
    if (u >= -.7 && u <= here.length + .3 && v <= DECK_HALF + .3 && h < DECK_Y - L.step) return false;
    const c = here.isle.centre, reach = here.isle.reach;
    if ((px - c[0]) * (px - c[0]) + (pz - c[1]) * (pz - c[1]) > reach * reach) return false;
    if (deck(here, px, pz) > h) return true;
    if (h < -L.wade) return false;
    const gx = (ground(px + .4, pz) - ground(px - .4, pz)) / .8, gz = (ground(px, pz + .4) - ground(px, pz - .4)) / .8;
    return gx * gx + gz * gz <= STEEP2;
  }

  function canStand(px, pz) { return firm(px, pz) && clearOfThings(px, pz); }
  // A move between two standing places: no jump up or down beyond a step.
  function canStep(x0, z0, x1, z1) {
    if (!canStand(x1, z1)) return false;
    const d = Math.hypot(x1 - x0, z1 - z0);
    return Math.abs(surface(x1, z1) - surface(x0, z0)) <= Math.max(L.step, d * STEEP);
  }

  // Pushes a wished place out of the round things, which turns a head-on walk into a slide around them.
  function nudge() {
    const blocks = here.isle.blocks;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i], r = b[2] + L.radius, dx = tryX - b[0], dz = tryZ - b[1], d2 = dx * dx + dz * dz;
      if (d2 >= r * r || d2 < 1e-12) continue;
      const k = (r + 1e-4) / Math.sqrt(d2);
      tryX = b[0] + dx * k; tryZ = b[1] + dz * k;
    }
  }

  function stride1(mx, mz) {
    const want = Math.hypot(mx, mz);
    if (want < 1e-6) return;
    tryX = x + mx; tryZ = z + mz;
    nudge();
    // round a thing, but never faster than walked and never backwards
    const nx = tryX - x, nz = tryZ - z, got = Math.hypot(nx, nz);
    if (got <= want * 1.2 && nx * mx + nz * mz > want * got * .05 && canStep(x, z, tryX, tryZ)) { x = tryX; z = tryZ; return; }
    for (let i = 0; i < FAN.length; i++) {
      const c = Math.cos(FAN[i]), s = Math.sin(FAN[i]);
      const px = x + (mx * c - mz * s) * c, pz = z + (mx * s + mz * c) * c;
      if (canStep(x, z, px, pz)) { x = px; z = pz; return; }
    }
    // wedged or at a corner: stop, the way back stays free
    vx *= .5; vz *= .5;
  }

  function toTrail() {
    const trails = here.isle.trails;
    let best = Infinity;
    for (let j = 0; j < trails.length; j++) {
      const line = trails[j];
      for (let i = 1; i < line.length; i++) {
        const ax = line[i - 1][0], az = line[i - 1][1], dx = line[i][0] - ax, dz = line[i][1] - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
        best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
      }
    }
    return best;
  }

  // What the foot lands on, for the sound of the step.
  function kind() {
    const id = here.isle.id;
    if (planks(here, x, z)) return 'plank';
    if (deck(here, x, z) > ground(x, z)) return 'stone';
    if (toTrail() < .85) return TRAIL_KIND[id] || 'grass';
    const h = ground(x, z);
    if (id === 'bank') return 'sand';
    if (id === 'palms') return h < 1.35 ? 'sand' : 'grass';
    if (h < 1.3) return 'stone';
    const pads = here.isle.pads;
    if (id === 'ruin') for (let i = 0; i < pads.length; i++) if (Math.hypot(x - pads[i][0], z - pads[i][1]) < pads[i][2] * .75) return 'stone';
    return 'grass';
  }

  function publish(moved, dt, speed) {
    const target = surface(x, z);
    feet = dt > 0 ? feet + (target - feet) * (1 - Math.exp(-14 * dt)) : target;
    out.x = x; out.z = z; out.floor = feet; out.y = feet + L.eye; out.moved = moved; out.speed = speed;
    out.bob = Math.sin(stride * Math.PI / .78) * L.bob * sway;
    out.ground = kind(); out.isle = here.isle.id;
    return out;
  }

  function step(dt, input) {
    dt = dt > 0 ? Math.min(dt, .1) : 0;
    let f = clamp(+input.forward || 0, -1, 1), r = clamp(+input.right || 0, -1, 1);
    const m = Math.hypot(f, r);
    if (m > 1) { f /= m; r /= m; }
    const pace = input.run ? L.run : L.walk, yaw = +input.yaw || 0, sn = Math.sin(yaw), cs = Math.cos(yaw);
    const k = 1 - Math.exp(-L.ease * dt);
    vx += ((-sn * f + cs * r) * pace - vx) * k; vz += ((-cs * f - sn * r) * pace - vz) * k;
    if (!f && !r && Math.hypot(vx, vz) < .06) vx = vz = 0;
    const startX = x, startZ = z, n = Math.max(1, Math.ceil(Math.hypot(vx, vz) * dt / L.stride));
    for (let i = 0; i < n; i++) stride1(vx * dt / n, vz * dt / n);
    const moved = Math.hypot(x - startX, z - startZ), speed = dt ? moved / dt : 0;
    stride += moved;
    sway += (clamp(speed / L.walk, 0, 1) - sway) * k;
    return publish(moved, dt, speed);
  }
  // ---- end of step ----

  function choose(px, pz) {
    const found = isleAt(px, pz, 6);
    here = list.find(p => p.isle === found) || list.find(p => found && p.isle.id === found.id) || list.reduce((a, b) =>
      Math.hypot(px - b.isle.centre[0], pz - b.isle.centre[1]) < Math.hypot(px - a.isle.centre[0], pz - a.isle.centre[1]) ? b : a);
  }

  return {
    step,
    // Step ashore. A place that cannot be stood on is exchanged for the nearest one that can.
    enter({ x: px, z: pz }) {
      choose(px, pz);
      x = px; z = pz; vx = vz = 0; stride = 0; sway = 0;
      if (!canStand(x, z)) search: for (let r = .25; r < 40; r += .25) for (let i = 0; i < 48; i++) {
        const a = i / 48 * Math.PI * 2, qx = px + Math.cos(a) * r, qz = pz + Math.sin(a) * r;
        if (canStand(qx, qz)) { x = qx; z = qz; break search; }
      }
      return publish(0, 0, 0);
    },
    // The movement rules, for path finding and tests; they apply to the island entered last.
    canStand, canStep,
    surface: (px, pz) => surface(px, pz),
  };
}
