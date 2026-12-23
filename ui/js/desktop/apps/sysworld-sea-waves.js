import { SWELL_TRAVEL } from './sysworld-sea-field.js';
// The swell as eight Gerstner waves. One table drives the vertex shader, the pixel normals and seaHeight().
const G = 9.81, TAU = Math.PI * 2;
// wavelength m, amplitude m, heading offset rad, steepness, phase, how strongly shelter calms it
const TABLE = [
  [31, .125, -.10, 1.1, 0.4, 1], [21, .092, .34, 1.2, 2.9, 1], [14, .066, -.47, 1.3, 5.1, .95], [9.7, .046, .13, 1.4, 1.7, .9],
  [6.6, .031, .78, 1.3, 4.2, .8], [4.5, .021, -.86, 1.2, 0.9, .7], [3.1, .014, .43, 1.1, 3.6, .6], [2.2, .009, -.29, 1.0, 5.8, .55],
];
export const WAVES = Object.freeze(TABLE.map(([length, amplitude, heading, steep, phase, shelter]) => {
  const k = TAU / length, a = SWELL_TRAVEL + heading;
  return Object.freeze({ length, amplitude, dx: Math.cos(a), dz: Math.sin(a), k, omega: Math.sqrt(G * k), steep, phase, shelter });
}));

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Same displacement as swSeaDisplace() in the vertex shader (without its distance filter).
function displace(field, x, z, t, count, out) {
  const f = field.sample(x, z), depth = -f.height, e = f.exposure;
  let ox = 0, oy = 0, oz = 0;
  for (let i = 0; i < count; i++) {
    const w = WAVES[i], a = w.amplitude * (1 + (e - 1) * w.shelter) * smooth(0, .3 + w.length * .07, depth);
    if (a <= 0) continue;
    const theta = w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase + 1.5 * Math.sin((w.dx * z - w.dz * x) * w.k * .23 + w.phase * 3), c = Math.cos(theta) * a * w.steep;
    ox += w.dx * c; oz += w.dz * c; oy += Math.sin(theta) * a;
  }
  out.x = ox; out.y = oy; out.z = oz;
  return out;
}

export function createSeaHeight(field, count) {
  const d = { x: 0, y: 0, z: 0 };
  // The surface point above (x, z) started somewhere else: walk back along the horizontal displacement.
  return function seaHeight(x, z, t) {
    let px = x, pz = z;
    for (let i = 0; i < 4; i++) { displace(field, px, pz, t, count, d); px = x - d.x; pz = z - d.z; }
    return displace(field, px, pz, t, count, d).y;
  };
}
