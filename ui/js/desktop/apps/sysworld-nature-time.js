// The look of a moment: time of day (the local clock or a fixed phase) with the weather laid over it, and the
// short glide from one look to the next. Every number comes from sysworld-phases.js.
import { PHASES, mixPhase } from './sysworld-phases.js';

export const GLIDE = 2.5;       // seconds after a manual change
const CLOCK_STEP = 10;          // seconds between two readings of the local clock: shadows are redrawn only then
const DEFAULTS = { overcast: 0, mist: 0, mistTop: 13, mistStart: 30, wet: 0 };

// Local clock: hour -> look. 'dawn' is the evening light with the sun low in the east.
const CLOCK = [[0, 'night'], [5, 'night'], [6.2, 'dawn'], [7, 'dawn'], [10, 'day'], [16.5, 'day'], [18.5, 'evening'], [19.6, 'evening'], [21, 'night'], [24, 'night']];

const smooth = t => t * t * (3 - 2 * t);
const luma = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;

export function copyLook(from, out = {}) {
  for (const key in from) {
    const v = from[key];
    if (Array.isArray(v)) { out[key] ||= [0, 0, 0]; out[key][0] = v[0]; out[key][1] = v[1]; out[key][2] = v[2]; } else out[key] = v;
  }
  return out;
}

export function mixLook(a, b, t, out = {}) {
  for (const key in b) {
    const to = b[key], from = a[key] ?? to;
    if (!Array.isArray(to)) { out[key] = from + (to - from) * t; continue; }
    out[key] ||= [0, 0, 0];
    for (let i = 0; i < 3; i++) out[key][i] = from[i] + (to[i] - from[i]) * t;
    if (key === 'sun') { const n = Math.hypot(...out.sun) || 1; for (let i = 0; i < 3; i++) out.sun[i] /= n; }
  }
  return out;
}

const table = {};
function base(name) {
  if (!table[name]) {
    const out = copyLook(DEFAULTS, mixPhase(name === 'dawn' ? 'evening' : name, name === 'dawn' ? 'evening' : name, 0, {}));
    if (name === 'dawn') out.sun[0] = -out.sun[0];
    table[name] = out;
  }
  return table[name];
}

// The unweathered look for a mode ('local', 'day', 'evening', 'night') at a date.
export function clockLook(mode, date, out = {}) {
  if (mode in PHASES) return copyLook(base(mode), out);
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  let k = 1;
  while (k < CLOCK.length - 1 && CLOCK[k][0] <= hour) k++;
  const [h0, from] = CLOCK[k - 1], [h1, to] = CLOCK[k];
  return mixLook(base(from), base(to), smooth(Math.min(1, Math.max(0, (hour - h0) / (h1 - h0)))), out);
}

/* Weather as changes of a phase. Colours: [tint, grey share, brightness] mixes a colour towards its own luminance
   times the tint; numbers: a factor (times) or a target (to). */
export const WEATHER = Object.freeze({
  clear: {},
  rain: {
    colour: {
      sunColor: [[.86, .92, 1.08], .75, 1], zenith: [[.80, .90, 1.12], .85, 1.35], horizon: [[.90, .97, 1.12], .86, .55], glow: [[.9, .95, 1.1], .85, .25],
      cloudLit: [[.93, .97, 1.08], .85, .36], cloudShade: [[.9, .96, 1.12], .7, .7], haze: [[.9, .98, 1.10], .85, .55], sunHaze: [[.9, .98, 1.10], .88, .34],
      seaDeep: [[.8, 1, 1.05], .35, .8], seaShallow: [[.8, 1, 1.02], .45, .55], seaScatter: [[.8, 1, 1.02], .45, .55], ground: [[.95, .98, 1.02], .5, .8],
    },
    times: { sunPower: .22, glowPower: .3, hazeDensity: 1.5, ambient: 1.12, exposure: .96, warmth: .2, stars: .05, contrast: 1.06, saturation: 1 },
    to: { cloudCover: .9, hazeHeight: 110, overcast: .92, wet: 1, mist: .0009, mistTop: 46, mistStart: 130 },
  },
  fog: {
    colour: {
      sunColor: [[1.12, .98, .80], .25, 1], horizon: [[1.02, 1, .99], .28, 1.08], haze: [[1.04, 1.01, .98], .45, 1.15], cloudShade: [[1, 1, 1.05], .2, 1.05],
    },
    times: { sunPower: .9, hazeDensity: 1.15, cloudCover: .55, ambient: 1.02 },
    to: { mist: .017, mistTop: 9, mistStart: 30, hazeHeight: 45 },
  },
});

export function applyWeather(look, name) {
  const w = WEATHER[name];
  if (!w) return look;
  for (const key in w.colour || {}) {
    const [tint, grey, bright] = w.colour[key], c = look[key], l = luma(c);
    for (let i = 0; i < 3; i++) c[i] = (c[i] + (l * tint[i] - c[i]) * grey) * bright;
  }
  for (const key in w.times || {}) look[key] *= w.times[key];
  for (const key in w.to || {}) look[key] = w.to[key];
  return look;
}

// The look on screen. step() returns true when it changed and the modules need the new values.
export function createTimeline({ mode = 'local', weather = 'clear', now = () => new Date() } = {}) {
  const look = {}, from = {}, target = {};
  let glide = 0, wait = 0, dirty = false;
  const aim = () => applyWeather(clockLook(mode, now(), target), weather);
  copyLook(aim(), look);
  return {
    look,
    get mode() { return mode; },
    get weather() { return weather; },
    get gliding() { return glide > 0; },
    set({ time, weather: next } = {}, { instant = false } = {}) {
      if (time && (time === 'local' || time in PHASES)) mode = time;
      if (next && next in WEATHER) weather = next;
      copyLook(look, from);
      aim();
      glide = instant ? 0 : GLIDE;
      if (instant) { copyLook(target, look); dirty = true; }
    },
    step(dt) {
      if (glide > 0) {
        glide = Math.max(0, glide - dt);
        mixLook(from, target, smooth(1 - glide / GLIDE), look);
        return true;
      }
      const changed = dirty;
      dirty = false;
      wait += dt;
      if (mode === 'local' && wait >= CLOCK_STEP) { wait = 0; aim(); copyLook(target, look); return true; }
      return changed;
    },
  };
}
