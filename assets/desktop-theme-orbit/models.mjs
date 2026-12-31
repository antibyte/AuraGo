// Space station, courier ship and ring ice of the Orbit desktop: node models.mjs <out dir>
// Writes models.bin and models.json (offsets, scale and named points). Deterministic: seeds only, no clock.
import fs from 'node:fs';
import path from 'node:path';
import { Mesh, mulberry, occlusion, pack, add, mul, norm, dot } from './mesh.mjs';

// Material numbers, shared with orbit-shaders.js
const HULL = 0, DARK = 1, GOLD = 2, SOLAR = 3, WINDOW = 4, RADIATOR = 5, RED = 6, GREEN = 7, BAY = 8, ENGINE = 9, ICE = 10, TRIM = 11;
const TAU = Math.PI * 2, polar = (r, a, y = 0) => [r * Math.cos(a), y, -r * Math.sin(a)];

// Scatter small boxes, tanks and pipes over a cylinder about local Y.
function greeble(m, rng, r, y0, y1, count, size, mats = [HULL, DARK, HULL, TRIM]) {
    for (let k = 0; k < count; k++) {
        const a = rng() * TAU, y = y0 + (y1 - y0) * rng(), s = size * (.5 + rng()), kind = rng(), mat = mats[Math.floor(rng() * mats.length)];
        m.at(polar(r, a, y), [-Math.sin(a), 0, -Math.cos(a)], [0, 1, 0], () => {
            if (kind < .62) m.box(s * (.6 + rng()), s * (.5 + rng() * 1.4), s * .7, { bevel: s * .1, mat });
            else if (kind < .84) m.tube([0, -s * .8, s * .2], [0, s * .8, s * .2], s * .24, 7, mat);
            else { m.box(s * .9, s * .9, s * .3, { bevel: s * .08, mat: DARK }); m.box(s * .5, s * .5, s * .7, { bevel: s * .06, mat }); }
        });
    }
}
const handrail = (m, r, y, posts, w = .0035) => { for (let i = 0; i < posts; i++) { const a = i / posts * TAU, b = (i + 1) / posts * TAU; m.bar(polar(r, a, y), polar(r, b, y), w, w, GOLD); m.bar(polar(r - .02, a, y), polar(r, a, y), w, w, GOLD); } };
const ribs = (r, y0, y1, count, depth, mat) => { const out = []; for (let i = 0; i < count; i++) { const a = y0 + (y1 - y0) * i / count, w = (y1 - y0) / count; out.push([r, a, HULL], [r, a + w * .82, mat], [r - depth, a + w * .84, mat], [r - depth, a + w * .98, mat]); } out.push([r, y1, HULL]); return out; };
const windowsOn = (m, r, y, from, to, count, w, h) => { for (let i = 0; i < count; i++) { const a = from + (to - from) * (i + .5) / count; m.at(polar(r, a, y), [-Math.sin(a), 0, -Math.cos(a)], [0, 1, 0], () => { m.box(w * 1.35, h * 1.4, .006, { bevel: .002, mat: DARK }); m.quad([-w / 2, -h / 2, .0045], [w / 2, -h / 2, .0045], [w / 2, h / 2, .0045], [-w / 2, h / 2, .0045], [[i * 3 + .1, .1], [i * 3 + .9, .1], [i * 3 + .9, .9], [i * 3 + .1, .9]], WINDOW); }); } };

// One sixth of the turning wheel: eight ring segments and a spoke. Radius 1, axis Y; the scene draws it six times.
function buildRotor() {
    const m = new Mesh(), rng = mulberry(41), SEGMENTS = 48, GAP = .006;
    for (let k = 0; k < SEGMENTS / 6; k++) {
        const a0 = k / SEGMENTS * TAU + GAP, a1 = (k + 1) / SEGMENTS * TAU - GAP, joint = k % 8 === 0, steps = 3, kind = joint ? 3 : [0, 0, 1, 0, 2, 0, 0, 1][k % 8];
        const H = joint ? .082 : .068, R1 = joint ? 1.068 : 1.055, R0 = joint ? .932 : .945, c = .024;
        // cross-section, counter-clockwise seen along the ring: [radius, y, material]
        const wall = [[R1, -H + c], [R1, H - c], [R1 - c, H], [R0 + c, H], [R0, H - c], [R0, -H + c], [R0 + c, -H], [R1 - c, -H]];
        const mats = kind === 3 ? [TRIM, HULL, HULL, HULL, TRIM, HULL, HULL, HULL] : kind === 2 ? [DARK, HULL, DARK, HULL, DARK, HULL, HULL, HULL] : [HULL, HULL, HULL, HULL, HULL, HULL, DARK, HULL];
        for (let e = 0; e < 8; e++) {
            const p = wall[e], q = wall[(e + 1) % 8], nr = q[1] - p[1], ny = -(q[0] - p[0]), len = Math.hypot(nr, ny), rows = [];
            for (let i = 0; i <= steps; i++) { const a = a0 + (a1 - a0) * i / steps, n = [nr / len * Math.cos(a), ny / len, -nr / len * Math.sin(a)]; rows.push([m.vertex(polar(p[0], a, p[1]), n, a, e * .2, mats[e]), m.vertex(polar(q[0], a, q[1]), n, a, e * .2 + len, mats[e])]); }
            for (let i = 0; i < steps; i++) { m.tri(rows[i][0], rows[i + 1][0], rows[i + 1][1]); m.tri(rows[i][0], rows[i + 1][1], rows[i][1]); }
        }
        for (const [a, flip] of [[a0, 1], [a1, 0]]) {                // end faces and the dark core between two segments
            const mid = m.vertex(polar(1, a, 0), polar(flip ? 1 : -1, a + Math.PI / 2 + Math.PI), 0, 0, DARK), rim = wall.map(q => m.vertex(polar(q[0], a, q[1]), polar(flip ? 1 : -1, a - Math.PI / 2), 0, 0, DARK));
            for (let i = 0; i < 8; i++) flip ? m.tri(mid, rim[(i + 1) % 8], rim[i]) : m.tri(mid, rim[i], rim[(i + 1) % 8]);
        }
        const mid = (a0 + a1) / 2, deg = a => mid + a * (a1 - a0);
        if (kind === 0 || kind === 1) {                              // window bands outside and inside, look-outs on the upper side
            windowsOn(m, R1 + .001, 0, a0 + .012, a1 - .012, 7, .0112, .022);
            for (let i = 0; i < 6; i++) { const a = deg((i + .5) / 6 - .5) * 1; m.at(polar(R0 - .001, a, .004), [Math.sin(a), 0, Math.cos(a)], [0, 1, 0], () => { m.box(.0145, .032, .006, { bevel: .002, mat: DARK }); m.quad([-.0052, -.012, .0045], [.0052, -.012, .0045], [.0052, .012, .0045], [-.0052, .012, .0045], [[i * 3 + k * 7 + .1, .1], [i * 3 + k * 7 + .9, .1], [i * 3 + k * 7 + .9, .9], [i * 3 + k * 7 + .1, .9]], WINDOW); }); }
        }
        const top = (a, r, draw) => m.at(polar(r, a, H), [-Math.sin(a), 0, -Math.cos(a)], [Math.cos(a), 0, -Math.sin(a)], draw);
        const under = (a, r, draw) => m.at(polar(r, a, -H), [Math.sin(a), 0, Math.cos(a)], [Math.cos(a), 0, -Math.sin(a)], draw);
        for (const place of [top, under]) {
            if (kind === 1) place(mid, 1, () => { m.box(.074, .058, .020, { bevel: .004, mat: HULL }); m.box(.050, .034, .034, { bevel: .003, mat: TRIM }); });
            if (kind === 2) place(mid, 1, () => { for (let i = -2; i <= 2; i++) m.box(.008, .070, .030, { bevel: .002, mat: RADIATOR, at: [i * .016, 0, .010] }); });
            for (let i = 0; i < 3; i++) place(deg(rng() * .7 - .35), .975 + rng() * .05, () => { const s = .006 + rng() * .010; m.box(s * 1.6, s, s * 1.5, { bevel: .0015, mat: rng() < .5 ? DARK : HULL }); });
        }
        if (!joint) { m.bar(polar(1.030, a0, H + .010), polar(1.030, a1, H + .010), .0028, .0028, GOLD); m.bar(polar(1.030, mid, H), polar(1.030, mid, H + .010), .0028, .0028, GOLD); }
    }
    m.turnY(TAU / 96, () => {                                       // the spoke meets the joint segment in its middle
        m.along([.17, 0, 0], [.95, 0, 0], len => {
            m.lathe([[.030, 0, HULL], [.030, .04, DARK], [.022, .05, HULL], [.022, len * .32, DARK], [.026, len * .33, HULL], [.026, len * .38, DARK], [.022, len * .39, HULL], [.022, len * .66, DARK], [.026, len * .67, HULL], [.026, len * .72, DARK], [.022, len * .73, HULL], [.022, len - .07, TRIM], [.036, len - .06, HULL], [.040, len, HULL]], 14, { caps: false });
        });
        for (const y of [-.040, .040]) { m.bar([.17, y, 0], [.93, y * .8, 0], .005, .005, DARK); for (let i = 0; i < 9; i++) { const x = .22 + i * .078; m.bar([x, y * .4, 0], [x, y * .97, 0], .004, .004, DARK); } }
        for (let i = 0; i < 5; i++) m.at([.28 + i * .135, .022, 0], [1, 0, 0], [0, 0, -1], () => { m.box(.020, .012, .010, { bevel: .002, mat: i % 2 ? TRIM : DARK }); });
        for (const z of [-1, 1]) m.box(.052, .030, .046, { bevel: .006, mat: TRIM, at: [.915, 0, z * .034] });
    });
    return m;
}

// Everything that stands still: spine, hangar, dish, solar wings, radiators.
function buildBody() {
    const m = new Mesh(), rng = mulberry(97);
    // spine from the hangar (bottom) to the mast (top)
    m.lathe([[.128, -.090, DARK], [.128, -.120, HULL], [.112, -.135, DARK], [.104, -.150, HULL]].reverse(), 36, { caps: false });
    m.lathe(ribs(.106, -.395, -.150, 3, .008, DARK), 36);
    m.lathe([[.090, -.470, DARK], [.090, -.395, DARK]], 28); m.lathe([[.118, -.450, TRIM], [.118, -.415, TRIM]], 36);
    m.lathe(ribs(.110, -.760, -.480, 3, .007, DARK), 36); m.lathe([[.085, -.490, DARK], [.085, -.465, DARK]], 28);
    m.lathe([[.104, .150, HULL], [.112, .135, DARK], [.128, .120, HULL], [.128, .090, DARK]].reverse(), 36, { caps: false });
    m.lathe(ribs(.106, .150, .420, 3, .008, DARK), 36); m.lathe([[.088, .420, DARK], [.088, .505, DARK]], 28); m.lathe([[.120, .440, TRIM], [.124, .450, HULL], [.124, .475, TRIM], [.120, .485, TRIM]], 36);
    m.lathe([[.098, .505, HULL], [.100, .620, DARK], [.092, .625, DARK], [.092, .640, HULL], [.096, .645, HULL], [.096, .700, HULL], [.070, .740, DARK], [.052, .745, HULL], [.052, .800, TRIM], [.060, .805, TRIM], [.060, .820, HULL], [.030, .850, HULL], [.022, .900, DARK]], 32);
    windowsOn(m, .1065, .235, 0, TAU, 26, .010, .015); windowsOn(m, .1065, .325, .3, 2.5, 9, .010, .015); windowsOn(m, .1105, -.620, 0, TAU, 28, .010, .015); windowsOn(m, .1065, -.265, 3.3, 5.9, 11, .010, .015); windowsOn(m, .099, .560, 0, TAU, 22, .010, .017);
    greeble(m, rng, .106, -.390, -.150, 46, .018); greeble(m, rng, .110, -.750, -.480, 52, .019); greeble(m, rng, .106, .155, .415, 40, .017); greeble(m, rng, .098, .510, .690, 30, .014); greeble(m, rng, .089, .425, .500, 30, .016, [DARK, TRIM, GOLD]); greeble(m, rng, .088, -.470, -.395, 34, .016, [DARK, TRIM, GOLD]);
    for (const [r, y] of [[.142, .408], [.142, -.470], [.132, .700], [.138, .145], [.138, -.145]]) handrail(m, r, y, 24);
    for (let i = 0; i < 7; i++) { const a = rng() * TAU; m.tube(polar(.114, a, -.745), polar(.114, a, -.17), .0042 + rng() * .003, 6, i % 3 ? DARK : GOLD); m.tube(polar(.114, a + .4, .16), polar(.114, a + .4, .60), .0042 + rng() * .003, 6, i % 2 ? HULL : DARK); }

    // the collar the wheel turns on
    m.lathe([[.150, -.075, DARK], [.172, -.062, HULL], [.172, -.022, TRIM], [.180, -.018, TRIM], [.180, .018, TRIM], [.172, .022, HULL], [.172, .062, DARK], [.150, .075, DARK]], 40);

    // docking hub with four ports and the open hangar
    m.lathe([[.110, -.760, DARK], [.150, -.790, HULL], [.158, -.800, HULL], [.158, -.935, TRIM], [.150, -.945, HULL], [.100, -.985, DARK], [.070, -1.000, DARK]].reverse(), 36);
    windowsOn(m, .1585, -.835, 0, TAU, 34, .010, .013); greeble(m, rng, .157, -.930, -.86, 40, .017);
    for (let i = 0; i < 4; i++) m.turnY(i * Math.PI / 2 + .45, () => {
        if (i === 0) {                                               // hangar: a frame with lit walls
            m.at([.215, -.868, 0], [0, 0, -1], [0, 1, 0], () => {
                const W = .078, H = .056, D = .085;
                for (const [x, y, w, h] of [[0, H + .012, W * 2 + .048, .024], [0, -H - .012, W * 2 + .048, .024], [W + .012, 0, .024, H * 2], [-W - .012, 0, .024, H * 2]]) m.box(w, h, D * 2, { bevel: .006, mat: HULL, at: [x, y, 0] });
                const f = D * .96, b = -D; const q = (a, bb, c, d) => m.quad(a, bb, c, d, null, BAY);
                q([-W, -H, f], [W, -H, f], [W, -H, b], [-W, -H, b]); q([-W, H, b], [W, H, b], [W, H, f], [-W, H, f]); q([-W, -H, b], [-W, H, b], [-W, H, f], [-W, -H, f]); q([W, -H, f], [W, H, f], [W, H, b], [W, -H, b]); q([-W, -H, b * .9], [W, -H, b * .9], [W, H, b * .9], [-W, H, b * .9]);
                for (const x of [-.045, .045]) m.box(.012, .010, D * 1.6, { mat: DARK, at: [x, -H + .005, 0] });
                for (const x of [-1, 1]) for (const y of [-1, 1]) m.box(.012, .012, .008, { mat: GREEN, at: [x * (W + .012), y * (H + .012), D + .003] });
            });
        } else {
            m.along([.140, -.868, 0], [.245, -.868, 0], len => { m.lathe([[.046, 0, HULL], [.046, .045, DARK], [.040, .050, DARK], [.040, .062, TRIM], [.052, .066, HULL], [.052, .088, DARK], [.040, .092, GOLD], [.040, len, DARK]], 22); });
        }
    });
    m.lathe([[.016, -1.090, TRIM], [.030, -1.070, DARK], [.030, -1.030, HULL], [.055, -1.000, HULL]], 18);

    // dish, mast and whip antennas
    m.tube([0, .90, 0], [0, .965, 0], .010, 8, DARK);
    m.at([0, .985, 0], norm([.86, -.18, .48]), norm([.42, .62, -.66]), () => {
        const dish = [], N = 9; for (let i = 0; i <= N; i++) { const r = .004 + .146 * i / N; dish.push([r, r * r * 2.1, HULL]); }
        m.lathe(dish, 36, { caps: false }); m.lathe(dish.map(([r, y]) => [r, y + .004, HULL]), 36, { caps: false, inside: true }); m.lathe([[.150, .045, TRIM], [.153, .048, TRIM], [.150, .052, TRIM]], 36, { caps: false });
        for (let i = 0; i < 3; i++) m.bar(polar(.140, i / 3 * TAU, .044), polar(.008, i / 3 * TAU, .125), .004, .004, DARK);
        m.lathe([[.012, .115, DARK], [.018, .130, TRIM], [.012, .150, DARK]], 12); m.box(.030, .026, .030, { bevel: .004, mat: DARK, at: [0, -.016, 0] });
    });
    for (const [x, z, h, r] of [[-.050, .035, .34, .0028], [-.062, -.010, .22, .0024], [.040, -.045, .27, .0024]]) { m.tube([x, .72, z], [x, .72 + h, z], r, 5, DARK); m.box(.008, .008, .008, { mat: RED, at: [x, .72 + h, z] }); }
    m.tube([-.070, .70, .040], [-.070, .80, .040], .004, 6, HULL); m.lathe([[.012, 0, HULL], [.012, .045, HULL]].map(([r, y, c]) => [r, y + .80, c]), 10);

    // two solar wings on a girder, two arrays each, tracking the sun
    for (const side of [-1, 1]) {
        m.box(.080, .070, .080, { bevel: .010, mat: DARK, at: [side * .135, .462, 0] });
        m.truss([side * .165, .462, 0], [side * .560, .462, 0], .052, 7, .0062, HULL);
        for (const x of [.27, .43]) { m.box(.046, .064, .060, { bevel: .006, mat: TRIM, at: [side * x, .462, 0] }); m.box(.030, .024, .090, { bevel: .004, mat: DARK, at: [side * x, .462, 0] }); }
        m.along([side * .555, .462, 0], [side * .640, .462, 0], len => m.lathe([[.040, 0, DARK], [.040, .020, HULL], [.030, .025, HULL], [.030, len - .02, GOLD], [.034, len, GOLD]], 18));
        const tilt = [0, Math.cos(.62), Math.sin(.62)];              // width direction of the arrays
        m.at([side * .640, .462, 0], [side, 0, 0], tilt, () => {
            m.tube([0, 0, 0], [1.02, 0, 0], .0085, 8, HULL);
            for (let i = 0; i < 5; i++) for (const up of [-1, 1]) {
                const x = .030 + i * .200, w = .188, h = .178, y = up * (.016 + h / 2);
                m.at([x + w / 2, y, 0], [1, 0, 0], [0, 1, 0], () => {
                    for (const [bx, by, bw, bh] of [[0, h / 2, w, .007], [0, -h / 2, w, .007], [w / 2, 0, .007, h], [-w / 2, 0, .007, h]]) m.box(bw, bh, .009, { mat: GOLD, at: [bx, by, 0] });
                    const u = w / 2 - .004, v = h / 2 - .004, uv = [[i * 8, 0], [i * 8 + 6, 0], [i * 8 + 6, 6], [i * 8, 6]];
                    m.quad([-u, -v, .003], [u, -v, .003], [u, v, .003], [-u, v, .003], uv, SOLAR); m.quad([u, -v, -.003], [-u, -v, -.003], [-u, v, -.003], [u, v, -.003], uv, SOLAR);
                });
            }
            for (let i = 0; i <= 5; i++) m.bar([.024 + i * .200, -.19, -.006], [.024 + i * .200, .19, -.006], .005, .005, HULL);
        });
    }
    // radiators, two pairs across the wings
    for (const side of [-1, 1]) for (const y of [-.315, -.615]) m.at([0, y, side * .115], [1, 0, 0], [0, 1, 0], () => {
        m.bar([0, 0, 0], [0, 0, side * .06], .014, .014, DARK);
        for (let i = 0; i < 4; i++) { const z = side * (.085 + i * .060); m.box(.007, .150, .054, { bevel: .002, mat: RADIATOR, at: [0, 0, z] }); }
        for (const h of [-.06, .06]) m.bar([0, h, side * .05], [0, h, side * .29], .009, .006, DARK);
    });
    for (const [p, mat] of [[[1.66, .462, .02], RED], [[-1.66, .462, .02], GREEN], [[0, -1.094, 0], RED]]) m.box(.014, .014, .014, { mat, at: p });
    return m;
}

// Courier ship: nose along +X, about one unit long.
function buildShip() {
    const m = new Mesh(), rng = mulberry(7);
    m.along([-.30, 0, 0], [.50, 0, 0], () => {
        m.lathe([[.060, 0, DARK], [.085, .020, HULL], [.092, .100, DARK], [.086, .108, DARK], [.086, .120, HULL], [.096, .130, HULL], [.096, .330, TRIM], [.090, .338, TRIM], [.090, .356, HULL], [.095, .364, HULL], [.092, .520, DARK], [.080, .530, HULL], [.074, .640, HULL], [.052, .735, DARK], [.024, .790, DARK], [.010, .800, DARK]], 28);
        greeble(m, rng, .094, .02, .50, 54, .024);
    });
    for (let i = 0; i < 7; i++) { const a = -.95 + i * .32; m.at([.31, Math.cos(a) * .083, Math.sin(a) * .083], [1, 0, 0], norm([0, -Math.sin(a), Math.cos(a)]), () => m.box(.070, .020, .010, { bevel: .003, mat: WINDOW })); }
    for (const side of [-1, 1]) {
        m.bar([-.06, 0, side * .08], [-.10, 0, side * .24], .100, .022, HULL); m.bar([-.18, .0, side * .08], [-.20, 0, side * .24], .050, .018, DARK);
        m.along([-.40, 0, side * .255], [.10, 0, side * .255], () => {
            m.lathe([[.046, .030, DARK], [.058, .045, HULL], [.060, .190, TRIM], [.056, .196, TRIM], [.056, .212, HULL], [.062, .222, HULL], [.060, .400, DARK], [.045, .440, HULL], [.020, .490, DARK]], 22);
            m.lathe([[.052, -.030, TRIM], [.040, .010, TRIM], [.034, .035, TRIM]], 20, { caps: false }); m.lathe([[.050, -.030, DARK], [.030, .020, DARK]], 20, { caps: false, inside: true });
            m.lathe([[.0, .004, ENGINE], [.034, .004, ENGINE]].reverse(), 18, { caps: false });
        });
        m.at([-.12, .0, side * .255], [1, 0, 0], [0, 0, side], () => { m.box(.12, .050, .005, { mat: RADIATOR, at: [0, .085, 0] }); });
        m.box(.012, .012, .012, { mat: side > 0 ? GREEN : RED, at: [.02, .0, side * .322] });
    }
    m.along([-.36, 0, 0], [-.28, 0, 0], () => { m.lathe([[.058, 0, TRIM], [.044, .045, TRIM], [.036, .080, TRIM]], 22, { caps: false }); m.lathe([[.056, 0, DARK], [.034, .060, DARK]], 22, { caps: false, inside: true }); m.lathe([[.0, .035, ENGINE], [.040, .035, ENGINE]].reverse(), 18, { caps: false }); });
    m.box(.200, .050, .070, { bevel: .010, mat: TRIM, at: [-.04, .100, 0] }); m.box(.10, .030, .050, { bevel: .006, mat: DARK, at: [-.06, .132, 0] }); m.tube([.10, .09, 0], [.06, .20, 0], .004, 6, DARK);
    m.box(.260, .040, .060, { bevel: .008, mat: DARK, at: [.02, -.100, 0] });
    return m;
}

// Ring ice: a convex block cut by random planes, roughened, flat shaded.
function buildIce(seed, cuts, rough) {
    const rng = mulberry(seed), planes = Array.from({ length: cuts }, () => { const y = rng() * 2 - 1, a = rng() * TAU, r = Math.sqrt(1 - y * y); return [[r * Math.cos(a), y, r * Math.sin(a)], .62 + .30 * rng()]; });
    const stretch = [1, .66 + .3 * rng(), .72 + .25 * rng()], bumps = Array.from({ length: 26 }, () => [norm([rng() - .5, rng() - .5, rng() - .5]), 5 + 9 * rng(), (rng() - .5) * rough]);
    const g = (1 + Math.sqrt(5)) / 2; let v = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(norm);
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let level = 0; level < 3; level++) { const mid = new Map(), half = (a, b) => { const k = Math.min(a, b) + ',' + Math.max(a, b); if (!mid.has(k)) { mid.set(k, v.length); v.push(norm(add(v[a], v[b]))); } return mid.get(k); }; f = f.flatMap(([a, b, c]) => { const x = half(a, b), y = half(b, c), z = half(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
    const m = new Mesh(); m.mat = ICE;
    const q = v.map(d => { let r = 1.3; for (const [n, h] of planes) { const k = dot(d, n); if (k > .05) r = Math.min(r, h / k); } for (const [n, w, h] of bumps) r += h * Math.exp(w * (dot(d, n) - 1)); const p = mul(d, r); return [p[0] * stretch[0], p[1] * stretch[1], p[2] * stretch[2]]; });
    for (const [a, b, c] of f) m.face(q[a], q[b], q[c], ICE);
    return m;
}

const out = path.resolve(process.argv[2] || '.'), started = Date.now();
const rotor = buildRotor(), body = buildBody(), ship = buildShip(), ice = [buildIce(11, 15, .10), buildIce(23, 11, .16), buildIce(37, 19, .08), buildIce(59, 9, .20)];
const wheel = Array.from({ length: 6 }, (_, k) => { const c = Math.cos(k * TAU / 6), n = Math.sin(k * TAU / 6); return { idx: rotor.idx, p: rotor.p.map(q => [q[0] * c + q[2] * n, q[1], -q[0] * n + q[2] * c]) }; });
const parts = [{ name: 'rotor', mesh: rotor, ao: occlusion(rotor, wheel, .16) }, { name: 'body', mesh: body, ao: occlusion(body, [body], .20) }, { name: 'ship', mesh: ship, ao: occlusion(ship, [ship], .16) }, ...ice.map((mesh, i) => ({ name: 'ice' + i, mesh, ao: occlusion(mesh, [mesh], .5, 24) }))];
const { header, body: bytes } = pack(parts);
const hangar = [.300 * Math.cos(.45), -.868, -.300 * Math.sin(.45)];
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'models.bin'), bytes);
fs.writeFileSync(path.join(out, 'models.json'), JSON.stringify({ stride: 16, parts: header, points: { hangar, hangarOut: norm([hangar[0], 0, hangar[2]]), mast: [-.050, 1.06, .035], wingRed: [1.66, .462, .02], wingGreen: [-1.66, .462, .02], keel: [0, -1.094, 0], engines: [[-.43, 0, .255], [-.43, 0, -.255], [-.36, 0, 0]] } }));
console.log(Object.entries(header).map(([k, h]) => `${k}: ${h.vertices} v ${h.indices / 3} t`).join('  '), `| ${(bytes.length / 1024).toFixed(0)} KB in ${((Date.now() - started) / 1000).toFixed(1)} s`);
