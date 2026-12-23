// Look of the three times of day: linear HDR colours, directions point from the island to the light (x east, z south).
// Sky, sea, terrain, sun and the final grade read this table, so one edit changes the whole picture consistently.
export const PHASES = Object.freeze({
  day: {
    sun: [-.52, .70, .49], sunColor: [1, .93, .80], sunPower: 4.2,
    zenith: [.045, .15, .42], horizon: [.42, .62, .86], ground: [.30, .27, .20], glow: [1, .90, .72], glowPower: .55,
    cloudLit: [1.55, 1.50, 1.42], cloudShade: [.42, .50, .66], cloudCover: .42,
    haze: [.50, .66, .84], hazeDensity: .00055, hazeHeight: 70, sunHaze: [1, .88, .66],
    seaDeep: [.004, .060, .120], seaShallow: [.030, .48, .46], seaScatter: [.012, .20, .22],
    ambient: 1.05, exposure: .86, stars: 0, lamps: 0, warmth: .10, contrast: 1.12, saturation: 1.12,
  },
  evening: {
    sun: [-.847, .262, -.462], sunColor: [1, .66, .34], sunPower: 6.2,
    zenith: [.042, .125, .35], horizon: [.92, .50, .25], ground: [.26, .19, .14], glow: [1.9, .92, .36], glowPower: 1.15,
    cloudLit: [2.40, 1.36, .70], cloudShade: [.33, .33, .47], cloudCover: .50,
    haze: [.62, .43, .35], hazeDensity: .00062, hazeHeight: 60, sunHaze: [1.45, .70, .29],
    seaDeep: [.005, .050, .100], seaShallow: [.035, .40, .39], seaScatter: [.014, .15, .17],
    ambient: 1.05, exposure: 1.0, stars: .04, lamps: .55, warmth: .24, contrast: 1.13, saturation: 1.13,
  },
  night: {
    sun: [-.46, .62, .63], sunColor: [.52, .68, 1], sunPower: .62,
    zenith: [.0055, .012, .036], horizon: [.030, .052, .105], ground: [.010, .012, .018], glow: [.30, .42, .70], glowPower: .20,
    cloudLit: [.105, .135, .215], cloudShade: [.014, .020, .040], cloudCover: .38,
    haze: [.026, .042, .082], hazeDensity: .00075, hazeHeight: 60, sunHaze: [.10, .15, .27],
    seaDeep: [.0012, .0060, .0160], seaShallow: [.0050, .036, .046], seaScatter: [.0012, .010, .016],
    ambient: .85, exposure: 1.8, stars: 1, lamps: 1, warmth: 0, contrast: 1.04, saturation: 1.05,
  },
});
const lerp = (a, b, t) => a + (b - a) * t;
export function mixPhase(from, to, t, out = {}) {
  const a = PHASES[from], b = PHASES[to];
  for (const key in a) {
    if (!Array.isArray(a[key])) { out[key] = lerp(a[key], b[key], t); continue; }
    out[key] ||= [0, 0, 0];
    for (let i = 0; i < 3; i++) out[key][i] = lerp(a[key][i], b[key][i], t);
    if (key === 'sun') { const n = Math.hypot(...out.sun) || 1; for (let i = 0; i < 3; i++) out.sun[i] /= n; }
  }
  return out;
}
