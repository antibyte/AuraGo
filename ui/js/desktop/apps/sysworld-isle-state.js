// What the things on the four small islands are doing: lamp, fires, column lamps, chest, chimes, bottle, the texts of
// the day and which level of a model to show. Pure: no three, no DOM, no clock; every step is given its own dt.
// scripts/test-system-world-isle-props.mjs.

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
export const smooth = t => { const v = clamp01(t); return v * v * (3 - 2 * v); };
const approach = (value, goal, step) => value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);

// ---- texts of the day ----
export const MESSAGES = Object.freeze([
  { key: 'sysworld.isles.bottle_1', fallback: 'The tide keeps no calendar, yet it is never late. Sit a while.' },
  { key: 'sysworld.isles.bottle_2', fallback: 'Someone far away is looking at the same water and thinking of nothing in particular. How lovely.' },
  { key: 'sysworld.isles.bottle_3', fallback: 'I wrote down everything I knew about the sea. Then a wave came, and now you know it too.' },
  { key: 'sysworld.isles.bottle_4', fallback: 'The city hums, the gulls argue, the sand says nothing. Listen to the sand.' },
  { key: 'sysworld.isles.bottle_5', fallback: 'If you found this, you took the long way. The long way was the point.' },
  { key: 'sysworld.isles.bottle_6', fallback: 'Tonight one star will be a little brighter. I will not tell you which. Go and look.' },
]);
export const STORIES = Object.freeze([
  { key: 'sysworld.isles.chest_1', fallback: 'Old coins, a brass cup and a ship ticket to a town no map remembers. Its date is still open.' },
  { key: 'sysworld.isles.chest_2', fallback: 'The wreck\u2019s pay chest. On top lies a note: the crew swam home and left the gold for someone with more time.' },
  { key: 'sysworld.isles.chest_3', fallback: 'A red bead, a blue one and a white one among the coins. A child once traded them for a whole afternoon.' },
]);
// The local calendar day as a number: it changes at the visitor's midnight.
export const dayNumber = date => Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
export const messageOfDay = date => MESSAGES[((dayNumber(date) % 6) + 6) % 6];
export const storyFor = (date, openings) => STORIES[(((dayNumber(date) + openings) % 3) + 3) % 3];

// ---- the lighthouse lamp: on from dusk to dawn by itself, E overrides until the next dusk or dawn ----
export function createLamp() {
  const state = { on: false, dark: false, override: null };
  return {
    state,
    step(night) {
      const dark = state.dark ? night > .3 : night > .4;
      if (dark !== state.dark) { state.dark = dark; state.override = null; }
      state.on = state.override ?? state.dark;
      return state.on;
    },
    toggle() { state.override = !state.on; state.on = state.override; return state.on; },
  };
}

// ---- a fire: grows when lit, burns until the visitor has been off the island for `away` seconds ----
export function createFire({ away = 300, rise = 1.8, fall = 1.2 } = {}) {
  const state = { lit: false, level: 0, gone: 0 };
  return {
    state,
    light() { state.lit = true; state.gone = 0; },
    out() { state.lit = false; },
    toggle() { state.lit ? this.out() : this.light(); return state.lit; },
    step(dt, offIsland) {
      state.gone = offIsland ? state.gone + dt : 0;
      if (state.lit && state.gone >= away) { state.lit = false; state.level = 0; }
      state.level = approach(state.level, state.lit ? 1 : 0, dt / (state.lit ? rise : fall));
      return state.level;
    },
  };
}

// ---- the column lamps of the ruin: they wake one after another once the altar fire burns ----
export function createColumns(count = 6, { delay = 1.6, gap = .6, fade = .7 } = {}) {
  const levels = new Float32Array(count);
  let since = 0;
  return {
    levels,
    // Returns true when a level changed.
    step(dt, lit, reduced = false) {
      since = lit ? since + dt : 0;
      let changed = false;
      for (let i = 0; i < count; i++) {
        // going out, the last one to wake is the first to sleep
        const wake = lit && (reduced || since >= delay + i * gap) ? 1 : 0;
        const next = approach(levels[i], wake, dt / (wake ? fade : fade * (.5 + .25 * (count - i))));
        if (next !== levels[i]) { levels[i] = next; changed = true; }
      }
      return changed;
    },
  };
}

// ---- the chest: the lid takes 1.4 s; it stays open while the visitor stays on the island ----
export const LID_SECONDS = 1.4, LID_ANGLE = 1.92;
export function createChest({ forget = 8 } = {}) {
  const state = { open: false, t: 0, angle: 0, openings: 0, gone: 0 };
  return {
    state,
    toggle() { state.open = !state.open; if (state.open) state.openings++; state.gone = 0; return state.open; },
    step(dt, offIsland, reduced = false) {
      state.gone = offIsland ? state.gone + dt : 0;
      if (state.open && state.gone >= forget) state.open = false;
      state.t = approach(state.t, state.open ? 1 : 0, dt / (reduced ? .15 : LID_SECONDS));
      state.angle = LID_ANGLE * smooth(state.t);
      return state.angle;
    },
  };
}

// ---- the six chimes: struck one after another, each a damped pendulum; a breeze moves them by itself ----
export const CHIME_GAP = .34, CHIME_DECAY = 2.4;
export function createChimes(lengths = [.68, .78, .88, .98, 1.08, 1.18]) {
  const omega = lengths.map(l => Math.sqrt(9.81 / (l * .62)));
  const swing = new Float32Array(lengths.length), cross = new Float32Array(lengths.length);
  let since = Infinity;
  return {
    swing, cross,
    get ringing() { return since < CHIME_GAP * lengths.length + 5 * CHIME_DECAY; },
    strike() { since = 0; },
    // swing and cross are the two pendulum angles in radians.
    step(dt, t, reduced = false) {
      since += dt;
      for (let i = 0; i < lengths.length; i++) {
        if (reduced) { swing[i] = cross[i] = 0; continue; }
        const own = since - i * CHIME_GAP;
        const struck = own > 0 && own < 20 ? .24 * Math.exp(-own / CHIME_DECAY) * Math.sin(omega[i] * own) : 0;
        swing[i] = struck + .022 * Math.sin(.93 * t + i * 1.7) * (.6 + .4 * Math.sin(.21 * t + i));
        cross[i] = .35 * struck * Math.cos(i * 2.1) + .016 * Math.sin(2.07 * t + i * .9);
      }
    },
  };
}

// ---- the bottle: E lifts it out of the water for a while, E again puts it back ----
export const BOTTLE_HOLD = 9, BOTTLE_RISE = .9;
export function createBottle() {
  const state = { held: false, t: 0, lift: 0, since: 0 };
  return {
    state,
    toggle() { state.held = !state.held; state.since = 0; return state.held; },
    drop() { state.held = false; },
    step(dt, reduced = false) {
      if (state.held) { state.since += dt; if (state.since >= BOTTLE_HOLD) state.held = false; }
      state.t = approach(state.t, state.held ? 1 : 0, dt / (reduced ? .15 : BOTTLE_RISE));
      state.lift = smooth(state.t);
      return state.lift;
    },
  };
}

// Which burning fire gets the one warm light and the one crackling loop: the nearest to the ear. -1 when none burns.
export function nearestFire(places, levels, x, z) {
  let best = -1, far = Infinity;
  for (let i = 0; i < places.length; i++) {
    if (!(levels[i] > 0)) continue;
    const d = Math.hypot(places[i][0] - x, places[i][2] - z);
    if (d < far) { far = d; best = i; }
  }
  return best;
}

// Model level by distance (m) to the island's middle: finer as one comes near, the far silhouette stays.
export const LOD_REACH = Object.freeze({ low: [0, 110], medium: [70, 190], high: [110, 260], ultra: [170, 360] });
export function lodFor(tier, distance, current = -1) {
  const [fine, mid] = LOD_REACH[tier] || LOD_REACH.high;
  const slack = level => current === level ? 1.12 : 1;
  if (distance < fine * slack(0)) return 0;
  return distance < mid * (current >= 0 && current <= 1 ? 1.12 : 1) ? 1 : 2;
}
