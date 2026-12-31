(function () {
    'use strict';

    // Orbit stage (global AuraOrbitStage). DOM-free and WebGL-free: where everything stands and when it moves.
    //  - world: the planet is the unit sphere at the origin, its pole is +Y, the rings lie in the plane y = 0, the camera stands
    //    on the +Z side above the rings. `view(width, height)` returns the camera of a picture size,
    //  - rings(count): the radial profile (colour and density) of the ringlets, grains(): the ice near the camera, which
    //    drifts with the orbital speed of its radius relative to the camera,
    //  - courier(t): the flight plan of the courier ship, stars(): the sky catalogue.
    // Everything is a function of a seed or of the clock value it gets, so a frozen frame is reproducible.
    const TAU = Math.PI * 2;
    const RING_IN = 1.28, RING_OUT = 2.72, DISTANCE = 2.18, ELEVATION = .078, ROLL = .070;
    const SUN = normal([-.94, .175, -.12]);
    const COURIER_CYCLE = 150, WEDGE = .88, MID = -.52;                 // ring ice exists in a wedge of the ring in front of the camera

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
    function mix(a, b, k) { return a + (b - a) * k; }
    function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
    function normal(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function rng(seed) {
        let a = seed >>> 0;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }

    // ---- Camera ------------------------------------------------------------------------------------
    // The lens is shifted instead of the camera turned, so the planet stays a circle at the edge of the picture.
    function view(width, height) {
        const w = Math.max(1, width), h = Math.max(1, height), k = smooth(.75, 1.5, w / h);           // 0 portrait, 1 landscape
        const radius = mix(Math.min(.44 * h, .92 * w), .80 * h, k), cx = mix(1.02 * w, Math.max(1.0 * w, w - .34 * h), k), cy = mix(.74, .635, k) * h;
        const ce = Math.cos(ELEVATION), se = Math.sin(ELEVATION), cr = Math.cos(ROLL), sr = Math.sin(ROLL);
        const eye = [0, DISTANCE * se, DISTANCE * ce], forward = [0, -se, -ce], x = [1, 0, 0], y = [0, ce, -se];
        const right = x.map((v, i) => v * cr - y[i] * sr), up = x.map((v, i) => v * sr + y[i] * cr);
        const span = Math.min(mix(w * .80, h * .66, k), w * .44);                                     // width of the station
        const station = { x: mix(.42, .385, k) * w, y: mix(.25, .315, k) * h, size: span };
        return { width: w, height: h, focal: radius * Math.sqrt(DISTANCE * DISTANCE - 1), cx, cy, radius, eye, forward, right, up, station, sun: SUN, sunView: [dot(SUN, right), dot(SUN, up), -dot(SUN, forward)], k };
    }
    // Picture position (from the top left) of a world point, with its distance along the view.
    function project(v, p) {
        const q = [p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]], z = dot(q, v.forward);
        return { x: v.cx + v.focal * dot(q, v.right) / z, y: v.cy - v.focal * dot(q, v.up) / z, z };
    }
    // What lies under a picture position: the planet, the rings or the sky.
    function pick(v, x, y) {
        const a = x - v.cx, b = v.cy - y, d = normal([0, 1, 2].map(i => v.right[i] * a + v.up[i] * b + v.forward[i] * v.focal));
        const m = dot(v.eye, d), disc = m * m - dot(v.eye, v.eye) + 1, near = disc > 0 ? -m - Math.sqrt(disc) : Infinity, plane = d[1] < 0 ? -v.eye[1] / d[1] : Infinity;
        const at = t => [v.eye[0] + d[0] * t, v.eye[1] + d[1] * t, v.eye[2] + d[2] * t], q = at(plane === Infinity ? 0 : plane), r = Math.hypot(q[0], q[2]);
        if (plane < near && r > RING_IN && r < RING_OUT) return { kind: 'rings', point: q };
        if (near < Infinity) return { kind: 'planet', point: at(near) };
        return { kind: 'sky', point: null };
    }

    // ---- Rings -------------------------------------------------------------------------------------
    function wave(seed) {                                              // smooth one-dimensional noise with octaves
        const r = rng(seed), table = Float32Array.from({ length: 1024 }, () => r() * 2 - 1);
        const one = x => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return mix(table[i & 1023], table[(i + 1) & 1023], k); };
        return (x, octaves) => { let s = 0, a = 1, n = 0; for (let o = 0; o < octaves; o++) { s += a * one(x); n += a; a *= .62; x = x * 2.13 + 31.7; } return s / n; };
    }
    // Density of the main regions from the inner to the outer edge: [radius, density, colour].
    const REGIONS = [[1.28, 0, [.42, .37, .34]], [1.33, .10, [.44, .39, .36]], [1.46, .20, [.50, .44, .40]], [1.52, .62, [.70, .60, .52]], [1.70, .86, [.80, .69, .59]], [1.80, .74, [.74, .58, .50]], [1.90, .92, [.84, .74, .65]], [2.015, .84, [.80, .71, .64]],
        [2.030, .05, [.40, .36, .34]], [2.075, .06, [.42, .38, .36]], [2.090, .70, [.72, .65, .60]], [2.26, .58, [.66, .61, .58]], [2.312, .55, [.68, .62, .58]], [2.318, .03, [.4, .36, .34]], [2.332, .03, [.4, .36, .34]], [2.338, .60, [.70, .62, .57]], [2.44, .44, [.62, .57, .55]], [2.50, .06, [.42, .40, .40]], [2.60, .05, [.44, .42, .42]], [2.612, .34, [.62, .58, .57]], [2.632, .30, [.6, .56, .55]], [2.645, .03, [.4, .4, .4]], [2.72, 0, [.4, .4, .4]]];
    function rings(count) {
        const data = new Uint8Array(count * 4), broad = wave(3), fine = wave(17), tint = wave(29);
        for (let i = 0; i < count; i++) {
            const r = mix(RING_IN, RING_OUT, (i + .5) / count); let n = 0;
            while (n < REGIONS.length - 2 && r > REGIONS[n + 1][0]) n++;
            const a = REGIONS[n], b = REGIONS[n + 1], k = smooth(a[0], b[0], r), body = mix(a[1], b[1], k);
            const ripple = .30 * broad(r * 34, 3) + .58 * fine(r * 190, 4), density = clamp(body * (1 + ripple * (1.25 - body * .55)) - .02, 0, .97), warm = tint(r * 22, 3);
            const light = .84 + .34 * fine(r * 120 + 400, 4);
            for (let c = 0; c < 3; c++) data[i * 4 + c] = 255 * clamp(mix(a[2][c], b[2][c], k) * light * (1 + warm * [.05, -.05, -.13][c]), 0, 1);
            data[i * 4 + 3] = 255 * density;
        }
        return data;
    }
    // Angular speed around the planet relative to the camera, which orbits with the rings below it.
    const HOME = DISTANCE * Math.cos(ELEVATION), PACE = .0105;
    const drift = r => PACE * (Math.pow(r, -1.5) - Math.pow(HOME, -1.5)) / Math.pow(HOME, -1.5) + PACE * .16;

    // Ring ice near the camera, the smallest first: radius, angle in the wedge, height above the ring plane, radius, seed.
    // Few large and many small pieces, as in a real ring.
    function grains(count) {
        const r = rng(71), out = new Float32Array(count * 5), list = [];
        for (let i = 0; i < count; i++) list.push([1.38 + .90 * r(), (r() * 2 - 1) * WEDGE, 0, Math.min(.0085, .00046 / Math.sqrt(1 - r())), r()]);
        list.sort((a, b) => a[3] - b[3]).forEach((p, i) => { p[2] = (r() + r() + r() - 1.5) * (.004 + 2.6 * p[3]); out.set(p, i * 5); });
        return out;
    }

    // ---- Sky ---------------------------------------------------------------------------------------
    // Stars in units of the picture (0..1): the scene thins them out by size. The band of the galaxy gets more of them.
    function band(x, y) { return y - (.02 + .36 * x) - .035 * Math.sin(x * 7); }                      // signed distance from its axis
    function stars(count) {
        const r = rng(9), out = [];
        while (out.length < count) {
            const x = r(), y = r(), near = Math.exp(-Math.pow(band(x, y) / .11, 2));
            if (r() > .16 + .84 * near) continue;
            const m = Math.pow(r(), 7.5), hue = r();
            out.push({ x, y, power: .10 + .90 * m, size: .62 + 1.5 * m, colour: hue < .16 ? [1, .80, .62] : hue < .34 ? [1, .93, .82] : hue < .76 ? [.94, .96, 1] : [.70, .82, 1], phase: r() * TAU, rate: .5 + 1.4 * r() });
        }
        return out;
    }

    // ---- Courier ship ------------------------------------------------------------------------------
    // One cycle: it leaves the hangar, turns, burns away towards the limb of the planet and comes back on a wide curve.
    // Returns the place in station units relative to the station (x right, y up, z towards the viewer) and the engine power.
    const PATH = [[0, [0, 0, 0]], [.075, [.10, -.02, .30]], [.15, [.55, -.06, .62]], [.27, [1.9, -.12, .55]], [.42, [4.3, .10, -1.6]], [.50, [6.0, .55, -4.6]], [.56, [5.0, 1.25, -6.6]], [.68, [1.2, 1.55, -5.2]], [.80, [-1.55, .85, -2.0]], [.89, [-.95, .05, .55]], [.95, [-.12, -.05, .48]], [1, [0, 0, 0]]];
    function along(u) {
        let i = 1; while (i < PATH.length - 1 && PATH[i][0] < u) i++;
        const p = k => PATH[clamp(k, 0, PATH.length - 1)], a = p(i - 1), b = p(i), t = clamp((u - a[0]) / (b[0] - a[0]), 0, 1), h = b[0] - a[0];
        const slope = k => { const l = p(k - 1), r = p(k + 1); return k <= 0 || k >= PATH.length - 1 ? [0, 0, 0] : [0, 1, 2].map(c => (r[1][c] - l[1][c]) / (r[0] - l[0])); };
        const m0 = slope(i - 1), m1 = slope(i), t2 = t * t, t3 = t2 * t;
        return [0, 1, 2].map(c => (2 * t3 - 3 * t2 + 1) * a[1][c] + (t3 - 2 * t2 + t) * h * m0[c] + (3 * t2 - 2 * t3) * b[1][c] + (t3 - t2) * h * m1[c]);
    }
    function courier(t) {
        const u = (((t / COURIER_CYCLE) % 1) + 1) % 1, leave = .10;                                    // docked for the first tenth
        if (u < leave) return { docked: true, u, at: [0, 0, 0], heading: [0, 0, 1], power: 0 };
        const k = (u - leave) / (1 - leave), at = along(k), e = .006, a = along(Math.max(0, k - e)), b = along(Math.min(1, k + e));
        const heading = normal([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), speed = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (2 * e);
        return { docked: false, u, at, heading, power: clamp(speed / 22, .12, 1) * smooth(0, .03, k) * smooth(1, .95, k) };
    }

    window.AuraOrbitStage = { view, project, pick, rings, grains, stars, band, courier, drift, rng, constants: Object.freeze({ RING_IN, RING_OUT, DISTANCE, ELEVATION, ROLL, WEDGE, MID, HOME, PACE, COURIER_CYCLE, SUN }) };
}());
