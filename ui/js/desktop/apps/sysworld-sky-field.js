// The cloud field: a handful of cumulus shapes built from nested puffs, and where each one stands in the sky.
// Shapes are in their own units (half width 1, base at y = 0); placements are in kilometres around the viewer.
const RAD = Math.PI / 180;

export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const MAX_PUFFS = 256;

// towers: [x, z, height, radius at the foot]
const SHAPES = [
  { seed: 11, width: .62, towers: [[-.05, 0, 1.08, .42], [.40, .1, .74, .33], [-.48, -.05, .50, .30]] },
  { seed: 23, width: .80, towers: [[-.42, 0, .84, .38], [.28, -.08, 1.02, .41], [.72, .1, .46, .26]] },
  { seed: 37, width: .95, towers: [[-.55, .05, .55, .30], [-.05, -.1, .82, .36], [.48, .08, .62, .31]] },
  { seed: 41, width: 1.00, towers: [[-.75, 0, .36, .22], [-.32, .1, .52, .27], [.12, -.08, .40, .25], [.52, .06, .58, .26], [.86, 0, .28, .18]] },
  { seed: 53, width: .70, towers: [[-.25, 0, .55, .36], [.30, .05, .44, .30]] },
  { seed: 67, width: .85, towers: [[.20, 0, 1.00, .44], [-.30, .12, .78, .38], [-.68, -.05, .45, .25], [.66, -.1, .66, .27]] },
  { seed: 79, width: 1.00, towers: [[-.6, .1, .22, .17], [-.1, -.12, .30, .20], [.35, .15, .24, .17], [.72, -.05, .18, .14]] },
  { seed: 83, width: .75, towers: [[-.34, 0, .66, .30], [.14, .04, .88, .37], [.50, -.04, .42, .24]] },
];
export const SHAPE_COUNT = SHAPES.length;

function buildShape(spec) {
  const rnd = seeded(spec.seed * 7919), puffs = [];
  const range = (a, b) => a + (b - a) * rnd();
  const add = (x, y, z, r) => { puffs.push([x, y, z, r]); return puffs.length - 1; };
  const trunk = [];
  for (const [tx, tz, height, foot] of spec.towers) {
    // flat heavy foot, then ever smaller heads leaning a little as they rise
    let x = tx, z = tz, y = foot * .42, r = foot;
    trunk.push(add(x, y, z, r));
    trunk.push(add(x + range(-.7, .7) * foot, foot * .24, z + range(-.6, .6) * foot, foot * range(.55, .75)));
    while (y + r < height) {
      y += r * range(.55, .8); x += range(-.45, .45) * r; z += range(-.3, .3) * r;
      r *= range(.84, 1.01);   // full heads up to the crown: a tower must never end in a point
      trunk.push(add(x, y, z, r));
    }
  }
  const sprout = (parents, per, shrink, out, up) => {
    for (const id of parents) {
      const [x, y, z, r] = puffs[id];
      for (let k = 0; k < per; k++) {
        if (puffs.length >= MAX_PUFFS) return;
        for (let tries = 0; tries < 12; tries++) {
          const a = range(0, Math.PI * 2), h = range(up, 1), s = Math.sqrt(1 - h * h);
          const cr = r * range(shrink * .75, shrink * 1.2);
          const c = [x + Math.cos(a) * s * r * out, y + h * r * out, z + Math.sin(a) * s * r * out];
          // only heads that break the surface sculpt the silhouette
          const buried = puffs.some((p, i) => i !== id && Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < p[3] - cr * .35);
          if (buried || c[1] < cr * .35) continue;
          grown.push(add(c[0], c[1], c[2], cr));
          break;
        }
      }
    }
  };
  let grown = [];
  sprout(trunk, 6, .50, .88, -.15);
  const first = grown; grown = [];
  sprout(first, 4, .46, .92, -.1);

  let x0 = 1e9, x1 = -1e9, y1 = 0, z1 = 0;
  for (const [x, y, z, r] of puffs) {
    x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r); z1 = Math.max(z1, Math.abs(z) + r);
  }
  const k = .75 / Math.max((x1 - x0) / 2, 1e-3), mid = (x0 + x1) / 2;
  const data = new Float32Array(MAX_PUFFS * 4);
  puffs.forEach(([x, y, z, r], i) => data.set([(x - mid) * k, y * k, z * k, r * k], i * 4));
  const top = y1 * k, deep = z1 * k;
  return { puffs: data, count: puffs.length, min: [-1, -.14, -deep - .18], max: [1, top + .18, deep + .18], top };
}

export const buildShapes = () => SHAPES.map(buildShape);

// Hand-set clouds: azimuth (degrees from north, east positive), distance km, base km, half width km, shape, height factor.
// North is what the hero view looks at, so the great towers stand there; the evening sun at -55 degrees keeps a window.
const HERO = [
  // left of the sun a broad mass, under it only a low far bank
  [-79, 29, .90, 4.6, 5, 1.10], [-69, 46, .80, 1.7, 6, .80], [-48, 56, .60, 3.2, 3, .70],
  // the north as the hero view sees it: a great tower, a gap, a heaped massif with a shoulder, a gap, a lesser tower
  [-35, 33, .75, 3.7, 0, 1.22], [-28, 40, .80, 2.2, 4, .90], [-16, 49, .70, 2.4, 6, .80], [-47, 41, .75, 2.1, 1, .85], [-23, 60, .60, 4.6, 3, .90],
  [-5, 33, .70, 4.7, 5, 1.04], [-43, 31, .80, 1.8, 4, 1.00], [-21, 30, .75, 2.1, 2, 1.10], [9, 31, .80, 2.4, 0, .95], [3, 25, .80, 1.5, 7, 1.00], [16, 42, .80, 2.0, 1, .90], [29, 26, .80, 2.9, 0, 1.18],
  [-11, 37, .75, 2.6, 7, 1.05], [8, 54, .60, 3.6, 5, .90], [12, 31, .80, 1.2, 4, .80], [22, 37, .80, 3.0, 5, .95],
  [40, 39, .90, 5.6, 3, 1.15], [55, 25, .90, 1.3, 4, .90], [73, 17, .85, 3.3, 1, 1.12], [95, 36, .95, 4.2, 2, .90],
  [112, 21, .90, 1.1, 6, .90], [129, 19, .85, 3.5, 5, 1.00], [151, 43, .90, 3.0, 3, .80], [166, 14, .95, 1.3, 7, 1.00],
  [178, 27, .90, 4.9, 1, .95], [-150, 41, .90, 1.9, 4, .90], [-136, 20, .90, 3.1, 0, .92], [-111, 31, .95, 1.4, 2, .90],
  [-97, 16, 1.0, 2.6, 5, .95],
  // the upper storey of the north sky, met when you look up from the street
  [-30, 6.0, 1.60, .60, 4, 1.05], [28, 5.5, 1.55, .55, 2, .95], [-88, 5.8, 1.6, .50, 4, .9],
];

export function placeClouds(seed = 4021) {
  const rnd = seeded(seed), range = (a, b) => a + (b - a) * rnd(), list = [];
  const push = (az, dist, base, size, shape, tall, rank) => list.push({
    az: az * RAD, dist, base, size, shape, tall, rank, wide: range(.8, 1.3), yaw: range(-.35, .35), mirror: rnd() < .5 ? -1 : 1,
    noise: [range(0, 1), range(0, 1), range(0, 1)],
  });
  // rank: a cloud shows while the phase's cover exceeds it
  HERO.forEach(([az, dist, base, size, shape, tall]) => push(az, dist, base, size, shape, tall, range(0, .33)));
  // the far bank that closes the horizon: clumps and clear stretches, small and large
  for (let i = 0; i < 52; i++) {
    const az = -180 + i * 360 / 52 + range(-9, 9);
    const sunGap = Math.abs(az + 55) < 9;
    const size = 1.0 + 6.5 * Math.pow(rnd(), 2.2);
    push(az, range(42, 80), range(.45, .85), size * (sunGap ? .5 : 1), [3, 6, 2, 3, 1][i % 5], range(.55, 1.15), range(0, .5));
  }
  // fair-weather cumulus between the towers and overhead, with wide blue gaps
  // they stay close, so that they ride above the towers instead of stacking in front of them
  for (let i = 0; i < 46; i++) {
    const az = -180 + (i * 137.508) % 360 + range(-6, 6);
    const dist = 1.9 + 4.6 * Math.pow(rnd(), .9), base = range(1.35, 1.75);
    const size = range(.18, .46) * (.6 + dist / 9), shape = [4, 6, 2, 4, 7][i % 5], tall = range(.75, 1.1), rank = range(.06, .9);
    // the window the low evening sun shines through
    if (Math.abs(az + 55) < 14 && Math.atan2(base, dist) / RAD < 24) continue;
    push(az, dist, base, size, shape, tall, rank);
  }
  // shreds and young puffs, the small end of the scale
  for (let i = 0; i < 30; i++) {
    const az = -180 + (i * 222.5) % 360 + range(-9, 9), dist = range(3.5, 13), base = range(1.0, 1.9);
    const size = range(.12, .25), rank = range(.1, .75);
    if (Math.abs(az + 55) < 12 && Math.atan2(base, dist) / RAD < 24) continue;
    push(az, dist, base, size, [6, 3, 4][i % 3], range(.45, .8), rank);
  }
  return list;
}
