// Ocean aquarium: where every animal is and what it does. Free of DOM and three.js, so node can run it.
//
// Fixed time step with interpolation, seeded, no allocations in the step or render path (only when a large
// animal gets a new route, a few times per minute). Positions are world metres, camera at the origin looking
// to -Z and pitched up. "Image plane" coordinates: v -1..1 bottom to top, u -aspect..aspect, depth is the
// distance along the camera axis.

export const STEP = 1 / 30;
const TAU = Math.PI * 2;
const TAN = Math.tan((25 * Math.PI) / 180);
const PITCH = (7.4 * Math.PI) / 180;
const CP = Math.cos(PITCH);
const SP = Math.sin(PITCH);
const SAND_Y = -1.62;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
// Math.hypot is several times slower than this in the hot loops
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrapAngle = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);

export function mulberry32(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function toWorld(u, v, d, out) {
    const yc = v * TAN * d;
    out.x = u * TAN * d;
    out.y = yc * CP + d * SP;
    out.z = yc * SP - d * CP;
    return out;
}

export function toImage(x, y, z, out) {
    const d = y * SP - z * CP;
    const k = 1 / (Math.max(d, 0.05) * TAN);
    out.u = x * k;
    out.v = (y * CP + z * SP) * k;
    out.d = d;
    return out;
}

// ---------------------------------------------------------------------------------------------------------
// Coarse nearest-depth grid of the reef plates

/** Min pooled depth of one plate. `data` = RGBA of *-data.webp, `alpha` = RGBA of the (downscaled) ambient picture. */
export function buildPlateGrid(plate, data, w, h, alpha, aw, ah, cols = 64, rows = 60) {
    const z = new Float32Array(cols * rows).fill(Infinity);
    const logFar = Math.log(60 / 0.8);
    for (let y = 0; y < h; y++) {
        const row = Math.min(rows - 1, (y * rows / h) | 0);
        const ay = Math.min(ah - 1, (y * ah / h) | 0);
        for (let x = 0; x < w; x++) {
            const ax = Math.min(aw - 1, (x * aw / w) | 0);
            if (alpha[(ay * aw + ax) * 4 + 3] < 110) continue;
            const i = (y * w + x) * 4;
            const depth = 0.8 * Math.exp(((data[i] * 256 + data[i + 1]) / 65535) * logFar);
            const c = row * cols + Math.min(cols - 1, (x * cols / w) | 0);
            if (depth < z[c]) z[c] = depth;
        }
    }
    return { id: plate.id, anchor: plate.anchor, rect: plate.rect, cols, rows, z };
}

/**
 * Screen placement of the plates: window image = plate image * s + (du, dv). The plate renderer publishes its
 * own placement in anchors[id]; without it (tests) the same rules are applied here.
 */
function plateTransforms(plates, aspect, reefScale, anchors) {
    return plates.map((p) => {
        const [u0, v0, u1] = p.rect;
        const given = anchors && anchors[p.id];
        if (given && Number.isFinite(given.offsetU)) return { g: p, s: given.scale, du: given.offsetU, dv: given.offsetV };
        const over = 0.016;
        let s = 1;
        let du = 0;
        if (p.anchor === 'left') { s = reefScale; du = Math.min(-aspect - over - u0 * s, 0.1 - u1 * s); }
        else if (p.anchor === 'right') { s = reefScale; du = Math.max(aspect + over - u1 * s, -0.1 - u0 * s); }
        else s = Math.max(1, (aspect + over) * 2 / (u1 - u0));
        return { g: p, s, du, dv: v0 * (1 - s) };
    });
}

export function createReef(plates) {
    let tf = plateTransforms(plates, 16 / 9, 1, null);
    function sample(t, u, v) {
        const g = t.g;
        const pu = (u - t.du) / t.s;
        const pv = (v - t.dv) / t.s;
        const [u0, v0, u1, v1] = g.rect;
        if (pu < u0 || pu > u1 || pv > v1) return Infinity;
        const col = Math.min(g.cols - 1, (((pu - u0) / (u1 - u0)) * g.cols) | 0);
        const row = clamp((((v1 - pv) / (v1 - v0)) * g.rows) | 0, 0, g.rows - 1);
        return g.z[row * g.cols + col];
    }
    function at(u, v) {
        let best = Infinity;
        for (let i = 0; i < tf.length; i++) {
            const z = sample(tf[i], u, v);
            if (z < best) best = z;
        }
        return best;
    }
    return {
        setView(aspect, reefScale, anchors) { tf = plateTransforms(plates, aspect, reefScale, anchors); },
        /** plate image coordinates to window image coordinates */
        place(id, u, v, out) {
            const t = tf.find((e) => e.g.id === id);
            if (!t) { out.u = u; out.v = v; return out; }
            out.u = u * t.s + t.du;
            out.v = v * t.s + t.dv;
            return out;
        },
        /** window image coordinates back to plate image coordinates */
        unplace(id, u, v, out) {
            const t = tf.find((e) => e.g.id === id);
            out.u = t ? (u - t.du) / t.s : u;
            out.v = t ? (v - t.dv) / t.s : v;
            return out;
        },
        at,
        /** nearest reef surface under a small footprint */
        near(u, v, ru, rv) {
            return Math.min(at(u, v), at(u - ru, v), at(u + ru, v), at(u, v - rv), at(u, v + rv));
        }
    };
}

// ---------------------------------------------------------------------------------------------------------
// Instance buffers: what the vertex shader gets

function group(id, capacity) {
    return {
        id,
        capacity,
        count: 0,
        pos: new Float32Array(capacity * 3),
        quat: new Float32Array(capacity * 4),
        // phase, amplitude, turn bend, scale
        anim: new Float32Array(capacity * 4),
        // pectoral phase, pectoral amplitude, fin ripple phase, seed
        anim2: new Float32Array(capacity * 4)
    };
}

// state vector of one swimmer, kept twice (previous and current step) for interpolation
const X = 0, Y = 1, Z = 2, YAW = 3, PIT = 4, ROL = 5, PH = 6, AMP = 7, BEND = 8, PPH = 9, PAMP = 10, FPH = 11, N = 12;

function writeInstance(g, i, prev, cur, o, a, scale, seed) {
    g.pos[i * 3] = lerp(prev[o + X], cur[o + X], a);
    g.pos[i * 3 + 1] = lerp(prev[o + Y], cur[o + Y], a);
    g.pos[i * 3 + 2] = lerp(prev[o + Z], cur[o + Z], a);
    const yaw = prev[o + YAW] + wrapAngle(cur[o + YAW] - prev[o + YAW]) * a;
    const pit = -lerp(prev[o + PIT], cur[o + PIT], a);
    const rol = lerp(prev[o + ROL], cur[o + ROL], a);
    // q = qYaw(Y) * qPitch(X) * qRoll(Z)
    const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
    const sx = Math.sin(pit / 2), cx = Math.cos(pit / 2);
    const sz = Math.sin(rol / 2), cz = Math.cos(rol / 2);
    g.quat[i * 4] = cy * sx * cz + sy * cx * sz;
    g.quat[i * 4 + 1] = sy * cx * cz - cy * sx * sz;
    g.quat[i * 4 + 2] = cy * cx * sz - sy * sx * cz;
    g.quat[i * 4 + 3] = cy * cx * cz + sy * sx * sz;
    g.anim[i * 4] = lerp(prev[o + PH], cur[o + PH], a) % TAU;
    g.anim[i * 4 + 1] = lerp(prev[o + AMP], cur[o + AMP], a);
    g.anim[i * 4 + 2] = lerp(prev[o + BEND], cur[o + BEND], a);
    g.anim[i * 4 + 3] = scale;
    g.anim2[i * 4] = lerp(prev[o + PPH], cur[o + PPH], a) % TAU;
    g.anim2[i * 4 + 1] = lerp(prev[o + PAMP], cur[o + PAMP], a);
    g.anim2[i * 4 + 2] = lerp(prev[o + FPH], cur[o + FPH], a) % TAU;
    g.anim2[i * 4 + 3] = seed;
}

// ---------------------------------------------------------------------------------------------------------
// Reef fish

// home: [plate, u, v, depth] in plate image coordinates (read off the target picture); ru/rv/rd = roaming radius
const HOMES = {
    'tang-blue': [
        { plate: 'reef-left', u: -0.93, v: -0.36, d: 3.3, ru: 0.3, rv: 0.2, rd: 0.9 },
        { plate: 'reef-right', u: 0.86, v: -0.45, d: 3.8, ru: 0.3, rv: 0.2, rd: 1.0 }
    ],
    'tang-yellow': [
        { plate: 'reef-right', u: 1.3, v: -0.5, d: 2.9, ru: 0.32, rv: 0.22, rd: 0.7 },
        { plate: 'reef-left', u: -0.72, v: -0.66, d: 3.6, ru: 0.28, rv: 0.16, rd: 0.9 }
    ],
    'moorish-idol': [{ plate: 'reef-right', u: 1.02, v: -0.22, d: 3.4, ru: 0.28, rv: 0.2, rd: 0.8 }],
    butterflyfish: [{ plate: 'reef-right', u: 1.48, v: -0.33, d: 2.7, ru: 0.24, rv: 0.2, rd: 0.6 }],
    anthiasL: [{ plate: 'reef-left', u: -1.2, v: -0.17, d: 3.0, ru: 0.3, rv: 0.13, rd: 0.5 }],
    anthiasR: [{ plate: 'reef-right', u: 1.42, v: -0.02, d: 3.6, ru: 0.22, rv: 0.12, rd: 0.5 }]
};

// against the corals the larger reef fish must not look like toys
const SHRINK = { 'tang-blue': 0.72, 'tang-yellow': 0.72, butterflyfish: 0.72, 'moorish-idol': 0.74 };

const HOVER = 0, TRAVEL = 1, NIBBLE = 2, LOOK = 3, FLEE = 4, CROSS = 5;

function reefRoster(tier) {
    const list = [];
    const add = (id, home, n, extra) => { for (let i = 0; i < n; i++) list.push(Object.assign({ id, home, k: i }, extra)); };
    add('clownfish', null, 2, { clown: true });
    add('tang-blue', HOMES['tang-blue'][0], 1);
    add('tang-yellow', HOMES['tang-yellow'][0], 1);
    add('moorish-idol', HOMES['moorish-idol'][0], 2, { pair: true });
    add('butterflyfish', HOMES.butterflyfish[0], 2, { pair: true });
    add('anthias', HOMES.anthiasL[0], tier === 'low' ? 6 : 10, { flock: 'L' });
    if (tier !== 'low') {
        add('tang-blue', HOMES['tang-blue'][1], 1);
        add('tang-yellow', HOMES['tang-yellow'][1], 1);
    }
    if (tier === 'high') add('anthias', HOMES.anthiasR[0], 6, { flock: 'R' });
    return list;
}

// ---------------------------------------------------------------------------------------------------------
// Large animals: routes as control points [f, v, depth]; f = fraction of half the window width, |f| > 1 is
// outside the frame. Depth above ~24 m vanishes in the haze.

const ROUTES = {
    manta: [
        [[-1.18, 0.6, 14], [-0.69, 0.545, 11.2], [-0.2, 0.52, 12], [0.35, 0.62, 15], [0.8, 0.74, 23]],
        [[0.5, 0.45, 23], [0, 0.5, 15], [-0.55, 0.52, 11.5], [-0.95, 0.66, 10.5], [-1.2, 0.85, 10]],
        [[-1.15, 0.42, 11], [-0.7, 0.55, 9.5], [-0.05, 0.72, 8.2], [0.6, 0.8, 9.5], [1.2, 0.75, 12]],
        [[1.15, 0.55, 13], [0.6, 0.42, 11.5], [-0.15, 0.4, 14], [-0.75, 0.55, 12], [-1.2, 0.5, 12]]
    ],
    turtle: [
        [[1.1, 0.12, 8], [0.72, 0.2, 7], [0.3, 0.3, 8], [-0.1, 0.45, 10], [-0.5, 0.7, 13], [-0.8, 0.9, 17]],
        [[-1.1, 0.3, 9], [-0.7, 0.24, 8], [-0.25, 0.32, 9.5], [0.2, 0.3, 12], [0.6, 0.45, 21]],
        [[-0.2, 0.2, 21], [0.15, 0.22, 13], [0.5, 0.16, 7.5], [0.85, 0.3, 6], [1.15, 0.6, 6.5]]
    ],
    'shark-reef': [
        [[1.15, 0.24, 12], [0.36, 0.17, 10], [-0.1, 0.22, 11.5], [-0.6, 0.22, 10.5], [-1.15, 0.3, 11]],
        [[-1.15, 0.2, 11], [-0.6, 0.3, 10], [0.1, 0.42, 9], [0.62, 0.42, 8], [1.0, 0.3, 9], [1.2, 0.2, 10]],
        [[0.2, 0.25, 23], [0.5, 0.2, 15], [0.45, 0.2, 10], [-0.1, 0.3, 8], [-0.75, 0.42, 7], [-1.2, 0.55, 7]]
    ],
    'shark-hammer': [
        [[-1.2, 0.45, 17], [-0.7, 0.35, 14], [0, 0.3, 16], [0.7, 0.42, 15], [1.2, 0.55, 14]],
        [[1.2, 0.35, 13], [0.75, 0.45, 11], [0.1, 0.6, 12], [-0.45, 0.45, 16], [-0.6, 0.35, 23]],
        [[-0.5, 0.3, 23], [-0.35, 0.3, 17], [0.15, 0.45, 12], [0.9, 0.62, 9], [1.2, 0.7, 9]]
    ],
    'whale-shark': [
        [[-1.2, 0.45, 17], [-0.7, 0.42, 14], [0, 0.45, 12.5], [0.75, 0.55, 14], [1.25, 0.62, 17]],
        [[1.2, 0.55, 16.5], [0.7, 0.6, 14], [-0.05, 0.62, 12.5], [-0.8, 0.5, 14.5], [-1.25, 0.4, 17]]
    ]
};

const BIG = {
    manta: { speed: 0.62, halfWidth: 0.33, scale: 1 },
    turtle: { speed: 0.4, halfWidth: 0.55, scale: 1 },
    'shark-reef': { speed: 0.72, halfWidth: 0.24, scale: 1 },
    'shark-hammer': { speed: 0.85, halfWidth: 0.17, scale: 1 },
    'whale-shark': { speed: 1.05, halfWidth: 0.25, scale: 1 }
};

const PATH_SAMPLES = 160;

function catmull(a, b, c, d, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}

// ---------------------------------------------------------------------------------------------------------
// School

export const SCHOOL_COUNT = { low: 220, medium: 320, high: 420 };
export const SCHOOL_HERO = 40;
const SCHOOL_MAX = 420;
const CELL = 0.34;
const HASH = 2048;

// ---------------------------------------------------------------------------------------------------------

export function createSimulation(options) {
    const { seed = 1, species, plates = [], anemone, emit = () => {}, firstWhaleDelay = 70 } = options;
    const rng = mulberry32(seed);
    const rand = (a, b) => a + rng() * (b - a);
    const reef = createReef(plates);
    let tier = options.tier || 'high';
    let aspect = options.aspect || 16 / 9;
    let reefScale = options.reefScale || 1;
    let anchors = options.anchors || null;
    reef.setView(aspect, reefScale, anchors);

    const lengthOf = (id) => (species[id] && species[id].lengthM) || 0.2;
    const img = { u: 0, v: 0, d: 0 };
    const img2 = { u: 0, v: 0, d: 0 };
    const w = { x: 0, y: 0, z: 0 };

    let time = 0;
    let acc = 0;
    let energy = 0;
    const pointer = { u: 0, v: 0, active: false };

    const groups = {};
    for (const id of ['tang-blue', 'clownfish', 'moorish-idol', 'butterflyfish', 'anthias', 'tang-yellow']) groups[id] = group(id, 16);
    for (const id of Object.keys(BIG)) groups[id] = group(id, 1);
    groups.scad = group('scad', SCHOOL_HERO);
    groups['scad-lod'] = group('scad-lod', SCHOOL_MAX - SCHOOL_HERO);

    // ----- reef fish ---------------------------------------------------------------------------------
    let fish = [];
    let cur = new Float64Array(0);
    let prev = new Float64Array(0);
    const flocks = { L: { x: 0, y: 0, z: 0, face: 1, next: 0 }, R: { x: 0, y: 0, z: 0, face: -1, next: 0 } };
    const clownHome = { x: 0, y: 0, z: 0 };
    let nextCrossing = 0;

    function homeImage(h, ou, ov, out) {
        reef.place(h.plate, h.u + ou, h.v + ov, out);
        // keep it on screen and out of the calm centre, also in narrow windows
        out.u = clamp(out.u, -aspect + 0.07, aspect - 0.07);
        out.v = clamp(out.v, -0.93, 0.8);
        if (aspect > 1 && Math.abs(out.u) < 0.55 && out.v > -0.5) out.u = h.plate === 'reef-left' ? -0.55 : 0.55;
        if (aspect <= 1 && out.v > -0.53) out.v = -0.53 - (out.v + 0.53) * 0.25;
        return out;
    }

    function marginOf(f, yaw) {
        return f.clown ? 0.09 : f.len * (0.16 + 0.42 * Math.abs(Math.cos(yaw))) + 0.02;
    }

    function limitAt(u, v, d, len) {
        const k = len * 0.4 / (Math.max(d, 0.5) * TAN);
        return reef.near(u, v, k, k * 0.6);
    }

    // a free point in the roaming volume of a home, written to f.tx/ty/tz
    function pickTarget(f, nibble) {
        const h = f.home;
        for (let tries = 0; tries < 12; tries++) {
            homeImage(h, rand(-h.ru, h.ru), rand(-h.rv, h.rv), img);
            const surf = limitAt(img.u, img.v, h.d, f.len);
            let d;
            if (nibble) {
                if (!Number.isFinite(surf) || surf > h.d + h.rd + 0.3) continue;
                d = surf - f.len * 0.45;
            } else {
                d = Math.min(h.d + rand(-h.rd, h.rd), surf - f.len * 0.9);
            }
            d = Math.max(d, 1.35);
            toWorld(img.u, img.v, d, w);
            if (w.y < SAND_Y + f.len) continue;
            f.tx = w.x; f.ty = w.y; f.tz = w.z;
            return true;
        }
        homeImage(h, 0, 0, img);
        toWorld(img.u, img.v, Math.max(1.35, Math.min(h.d, limitAt(img.u, img.v, h.d, f.len) - f.len)), w);
        f.tx = w.x; f.ty = w.y; f.tz = w.z;
        return false;
    }

    function placeFish(f, o) {
        if (f.clown) {
            cur[o + X] = clownHome.x + rand(-0.02, 0.02) + (f.k ? 0.11 : -0.09);
            cur[o + Y] = clownHome.y + rand(-0.01, 0.02) + (f.k ? -0.035 : 0.05);
            cur[o + Z] = clownHome.z + (f.k ? 0.02 : -0.02);
            f.tx = cur[o + X]; f.ty = cur[o + Y]; f.tz = cur[o + Z];
        } else {
            pickTarget(f, false);
            cur[o + X] = f.tx; cur[o + Y] = f.ty; cur[o + Z] = f.tz;
        }
        // the lower side of the pair follows its leader
        if (f.pair && f.k === 1) {
            const lead = o - N;
            cur[o + X] = cur[lead + X] - 0.22; cur[o + Y] = cur[lead + Y] - 0.09; cur[o + Z] = cur[lead + Z] + 0.04;
            clampIntoReef(f, o);
        }
        clampIntoReef(f, o);
        prev.copyWithin(o, 0, 0);
        for (let k = 0; k < N; k++) prev[o + k] = cur[o + k];
    }

    function clampIntoReef(f, o) {
        for (let i = 0; i < 4; i++) {
            toImage(cur[o + X], cur[o + Y], cur[o + Z], img);
            const lim = limitAt(img.u, img.v, img.d, f.len) - marginOf(f, cur[o + YAW]);
            if (img.d <= lim) return;
            toWorld(img.u, img.v, Math.max(1.2, lim - 0.02), w);
            cur[o + X] = w.x; cur[o + Y] = w.y; cur[o + Z] = w.z;
        }
    }

    function spread(f) {
        const k = clamp(aspect / 1.4, 0.35, 1);
        f.ox = rand(-0.62, 0.62) * k; f.oy = rand(-0.42, 0.4) * k; f.oz = rand(-0.4, 0.4);
        // each anthias looks its own way
        f.bias = rand(-0.75, 0.75) + (rng() < 0.22 ? Math.PI : 0);
    }

    function updateAnemone() {
        const a = anemone || [-1.15, -0.66, 2.8];
        reef.place('reef-left', a[0], a[1], img);
        img.u = clamp(img.u, -aspect + 0.1, aspect - 0.1);
        const d = Math.min(a[2] - 0.22, reef.near(img.u, img.v, 0.05, 0.04) - 0.14);
        toWorld(img.u, img.v + 0.045, Math.max(1.5, d), clownHome);
    }

    function updateFlocks(dt) {
        for (const key of ['L', 'R']) {
            const c = flocks[key];
            const h = key === 'L' ? HOMES.anthiasL[0] : HOMES.anthiasR[0];
            homeImage(h, Math.sin(time * 0.071 + (key === 'L' ? 0 : 2)) * h.ru * 0.45, Math.sin(time * 0.113 + 1) * h.rv * 0.6, img);
            const d = Math.min(h.d + Math.sin(time * 0.05) * h.rd * 0.5, limitAt(img.u, img.v, h.d, 0.3) - 0.2);
            toWorld(img.u, img.v, Math.max(1.6, d), w);
            const k = dt > 0 ? 1 - Math.exp(-dt / 2) : 1;
            c.x += (w.x - c.x) * k; c.y += (w.y - c.y) * k; c.z += (w.z - c.z) * k;
            if (time > c.next) { c.next = time + rand(9, 22); c.face = rng() < 0.72 ? (key === 'L' ? 1 : -1) : (key === 'L' ? -1 : 1); }
        }
    }

    function buildFish() {
        const roster = reefRoster(tier);
        const next = new Float64Array(roster.length * N);
        const before = new Float64Array(roster.length * N);
        const list = roster.map((r, i) => {
            const old = fish.findIndex((f) => f.id === r.id && f.home === r.home && f.k === r.k);
            if (old >= 0) {
                next.set(cur.subarray(old * N, old * N + N), i * N);
                before.set(prev.subarray(old * N, old * N + N), i * N);
                return fish[old];
            }
            // narrow windows show a smaller reef: its fish shrink with it
            const len = lengthOf(r.id) * (r.clown ? (r.k ? 1.05 : 1.3) : r.flock ? rand(0.62, 1.18) : rand(0.93, 1.07) * (SHRINK[r.id] || 1))
                * (0.45 + 0.55 * reefScale);
            return Object.assign({}, r, {
                fresh: true, len, scale: len, seed: rng(), state: HOVER, until: rand(0.5, 4), tx: 0, ty: 0, tz: 0,
                speed: 0.05, yawRate: 0, burst: 0, glide: 0, face: rng() < 0.5 ? -1 : 1,
                ox: 0, oy: 0, oz: 0
            });
        });
        fish = list;
        cur = next;
        prev = before;
        updateAnemone();
        list.forEach((f, i) => {
            if (!f.fresh) return;
            f.fresh = false;
            spread(f);
            const o = i * N;
            cur[o + YAW] = f.face * Math.PI / 2 + rand(-0.35, 0.35);
            cur[o + PH] = rand(0, TAU); cur[o + PPH] = rand(0, TAU); cur[o + FPH] = rand(0, TAU);
            cur[o + PAMP] = 1; cur[o + AMP] = 0.2;
            if (f.flock) {
                updateFlocks(0);
                const c = flocks[f.flock];
                cur[o + X] = c.x + f.ox; cur[o + Y] = c.y + f.oy; cur[o + Z] = c.z + f.oz;
                cur[o + YAW] = c.face * Math.PI / 2 + f.bias;
                cur[o + PIT] = rand(-0.25, 0.25);
                clampIntoReef(f, o);
                for (let k = 0; k < N; k++) prev[o + k] = cur[o + k];
            } else {
                placeFish(f, o);
            }
        });
        unstack();
    }

    // half the length of a fish in image units
    const imageRadius = (f, d) => f.len * 0.55 / (Math.max(d, 0.6) * TAN);

    function covers(i) {
        const f = fish[i];
        toImage(cur[i * N], cur[i * N + 1], cur[i * N + 2], img);
        const r = imageRadius(f, img.d);
        for (let j = 0; j < i; j++) {
            if (fish[j].id === f.id) continue;
            toImage(cur[j * N], cur[j * N + 1], cur[j * N + 2], img2);
            const gap = (r + imageRadius(fish[j], img2.d)) * 1.15 + 0.012;
            if (Math.abs(img.u - img2.u) < gap && Math.abs(img.v - img2.v) < gap * 0.85) return true;
        }
        return false;
    }

    // the first picture has no fish of one kind lying on top of another
    function unstack() {
        fish.forEach((f, i) => {
            const o = i * N;
            for (let tries = 0; tries < 60 && !f.clown && covers(i); tries++) {
                if (f.flock) {
                    spread(f);
                    const c = flocks[f.flock];
                    cur[o + X] = c.x + f.ox; cur[o + Y] = c.y + f.oy; cur[o + Z] = c.z + f.oz;
                } else {
                    pickTarget(f, false);
                    cur[o + X] = f.tx; cur[o + Y] = f.ty; cur[o + Z] = f.tz;
                }
                clampIntoReef(f, o);
            }
            for (let k = 0; k < N; k++) prev[o + k] = cur[o + k];
        });
    }

    function stepFish(f, o, i, dt, lively) {
        let x = cur[o + X], y = cur[o + Y], z = cur[o + Z];
        let yaw = cur[o + YAW], pit = cur[o + PIT];
        toImage(x, y, z, img);
        const pu = img.u, pv = img.v, depth = img.d;
        f.until -= dt * lively;

        let gx = f.tx, gy = f.ty, gz = f.tz;
        let cruise = f.clown ? 0.14 : f.flock ? 0.13 : 0.26;
        let faceYaw = f.face * Math.PI / 2;
        let wantPitch = null;

        // state transitions
        if (f.clown) {
            if (f.until <= 0) {
                const r = rng();
                f.state = r < 0.25 ? TRAVEL : HOVER;
                f.until = f.state === TRAVEL ? rand(0.6, 1.3) : rand(0.6, 2.4);
                const reach = f.state === TRAVEL ? 0.2 : 0.07;
                f.tx = clownHome.x + rand(-reach, reach) + (f.k ? 0.09 : -0.07);
                f.ty = clownHome.y + rand(-0.06, 0.1) + (f.state === TRAVEL ? 0.08 : 0) + (f.k ? -0.04 : 0.04);
                f.tz = clownHome.z + rand(-0.05, 0.02);
                if (rng() < 0.35) f.face = -f.face;
                faceYaw = f.face * Math.PI / 2;
            }
            cruise = f.state === TRAVEL ? 0.28 : 0.09;
        } else if (f.flock) {
            const c = flocks[f.flock];
            if (f.until <= 0) {
                f.until = rand(0.8, 3.5);
                spread(f);
            }
            gx = c.x + f.ox; gy = c.y + f.oy + Math.sin(time * 1.3 + f.seed * 20) * 0.025; gz = c.z + f.oz;
            faceYaw = c.face * Math.PI / 2 + f.bias + Math.sin(time * 0.4 + f.seed * 30) * 0.35;
            cruise = 0.16;
        } else if (f.pair && f.k === 1) {
            const l = o - N;
            const ly = cur[l + YAW];
            gx = cur[l + X] - Math.sin(ly) * f.len * 1.15 + Math.cos(ly) * 0.06;
            gy = cur[l + Y] - f.len * 0.4 + Math.sin(time * 0.6 + f.seed * 9) * 0.04;
            gz = cur[l + Z] - Math.cos(ly) * f.len * 1.15 - Math.sin(ly) * 0.06;
            faceYaw = ly;
            cruise = 0.34;
            f.state = fish[i - 1].state === NIBBLE && Math.hypot(gx - x, gy - y, gz - z) < 0.3 ? NIBBLE : HOVER;
            if (f.state === NIBBLE) wantPitch = -0.35;
        } else {
            if (f.state === CROSS) {
                cruise = 0.3;
                if (Math.hypot(gx - x, gy - y, gz - z) < 0.3 || f.until <= 0) {
                    f.state = TRAVEL; f.until = 14; pickTarget(f, false);
                }
            } else if (f.until <= 0 || (f.state === TRAVEL && Math.hypot(gx - x, gy - y, gz - z) < f.len * 0.8)) {
                const r = rng();
                if (f.state === TRAVEL || f.state === FLEE) { f.state = HOVER; f.until = rand(1.2, 4.5); f.face = Math.sin(yaw) >= 0 ? 1 : -1; }
                else if (r < 0.52) { f.state = TRAVEL; f.until = rand(5, 11); pickTarget(f, false); }
                else if (r < 0.75 && pickTarget(f, true)) { f.state = NIBBLE; f.until = rand(3.5, 8); }
                else { f.state = LOOK; f.until = rand(1.5, 4); f.face = -f.face; }
                gx = f.tx; gy = f.ty; gz = f.tz;
                faceYaw = f.face * Math.PI / 2;
            }
            if (f.state === NIBBLE && Math.hypot(gx - x, gy - y, gz - z) < f.len * 1.3) {
                // head down, small pecks
                wantPitch = -0.62 - Math.max(0, Math.sin(time * 5.5 + f.seed * 40)) * 0.14;
                faceYaw = f.face * 1.15;
                cruise = 0.07;
            }
        }

        // direction to the goal
        let dx = gx - x, dy = gy - y, dz = gz - z;
        const dist = Math.hypot(dx, dy, dz);

        // keep apart from each other
        let ax = 0, ay = 0, az = 0;
        for (let j = 0; j < fish.length; j++) {
            if (j === i) continue;
            const q = j * N;
            const ex = x - cur[q + X], ey = y - cur[q + Y], ez = z - cur[q + Z];
            const e = len3(ex, ey, ez);
            const min = (f.len + fish[j].len) * 0.72;
            if (e < min && e > 1e-4) {
                const k = (min - e) / (min * e);
                ax += ex * k; ay += ey * k; az += ez * k;
            }
        }

        // and do not swim across another kind in the picture
        if (!f.clown) {
            const r = imageRadius(f, depth);
            for (let j = 0; j < fish.length; j++) {
                if (j === i || fish[j].id === f.id) continue;
                toImage(cur[j * N], cur[j * N + 1], cur[j * N + 2], img2);
                const gap = r + imageRadius(fish[j], img2.d) + 0.015;
                const eu = pu - img2.u, ev = pv - img2.v;
                const e = Math.sqrt(eu * eu + ev * ev) + 1e-4;
                if (e >= gap) continue;
                const k = (1 - e / gap) * 0.75 / e;
                ax += eu * k; ay += ev * k;
            }
        }

        // the pointer startles softly
        if (pointer.active) {
            const eu = pu - pointer.u, ev = pv - pointer.v;
            const e = Math.hypot(eu, ev);
            if (e < 0.22 && e > 1e-4) {
                const k = (1 - e / 0.22) * 1.6;
                toWorld(pu + eu / e, pv + ev / e, depth, w);
                const wx = w.x - x, wy = w.y - y, wz = w.z - z, wl = Math.hypot(wx, wy, wz) || 1;
                ax += wx / wl * k; ay += wy / wl * k * 0.6; az += wz / wl * k * 0.3;
                cruise = Math.max(cruise, 0.42);
                if (!f.clown && !f.flock && f.state !== FLEE) { f.state = FLEE; f.until = 1.4; }
            }
        }

        // stay in the picture
        const over = Math.abs(pu) - (aspect - 0.09);
        if (over > 0 && f.state !== CROSS) ax -= Math.sign(pu) * Math.min(over * 9, 1.4);

        const avoid = Math.hypot(ax, ay, az);
        const urgency = smooth(f.len * 0.35, f.len * 2.2, dist);
        const holding = !f.clown && urgency < 0.05 && avoid < 0.2;
        let hx = dx / (dist || 1) * urgency + ax * 1.6;
        let hy = dy / (dist || 1) * urgency + ay * 1.6;
        let hz = dz / (dist || 1) * urgency + az * 1.6;
        // near the goal the fish shows its flank again
        const still = 1 - clamp(urgency + avoid, 0, 1);
        hx += Math.sin(faceYaw) * still; hz += Math.cos(faceYaw) * still;

        const goalYaw = Math.atan2(hx, hz);
        const flat = Math.hypot(hx, hz);
        let goalPitch = wantPitch !== null ? wantPitch : f.flock && urgency < 0.5 ? Math.sin(time * 0.9 + f.seed * 70) * 0.22 : clamp(Math.atan2(hy, Math.max(flat, 0.35)), -0.55, 0.55);

        const turn = wrapAngle(goalYaw - yaw);
        const maxRate = (f.state === FLEE ? 4.2 : f.clown || f.flock ? 3.2 : 1.9) * lively;
        const rate = clamp(turn * 2.6, -maxRate, maxRate);
        f.yawRate += (rate - f.yawRate) * Math.min(1, dt * 6);
        yaw = wrapAngle(yaw + f.yawRate * dt);
        pit += (goalPitch - pit) * Math.min(1, dt * 2.5);

        // burst and glide
        let want = holding ? 0.012 : cruise * clamp(urgency + avoid, 0.12, 1);
        let beating = false;
        if (want > 0.1) {
            if (f.burst > 0) { f.burst -= dt; beating = true; if (f.burst <= 0) f.glide = rand(0.35, 1.3); }
            else if (f.glide > 0 && f.speed > want * 0.55) f.glide -= dt;
            else { f.burst = rand(0.35, 0.9); f.glide = 0; beating = true; }
        }
        const goalSpeed = want > 0.1 ? (beating ? want * 1.3 : want * 0.35) : want;
        f.speed += (goalSpeed * lively - f.speed) * Math.min(1, dt * (beating ? 3.2 : 0.9));
        if (Math.abs(turn) > 1.8 && f.speed > 0.12) f.speed -= (f.speed - 0.12) * Math.min(1, dt * 4);

        const cp = Math.cos(pit);
        x += Math.sin(yaw) * cp * f.speed * dt;
        y += Math.sin(pit) * f.speed * dt * (wantPitch !== null ? 0.2 : 1);
        z += Math.cos(yaw) * cp * f.speed * dt;
        // small corrections with the pectorals: hovering fish can move up, down and a little sideways
        const scull = Math.min(1, dt * 0.9);
        x += clamp(dx, -0.2, 0.2) * scull * 0.45 + ax * dt * 0.08;
        y += clamp(dy, -0.2, 0.2) * scull * 0.7 + ay * dt * 0.08 + Math.sin(time * 1.7 + f.seed * 50) * 0.006 * dt * 3;
        z += clamp(dz, -0.2, 0.2) * scull * 0.45 + az * dt * 0.08;
        if (y < SAND_Y + f.len * 0.4) y = SAND_Y + f.len * 0.4;

        toImage(x, y, z, img2);
        const beyond = Math.abs(img2.u) - (aspect - 0.02);
        if (beyond > 0 && f.state !== CROSS) {
            x -= Math.sign(img2.u) * Math.min(beyond * TAN * img2.d, 0.45 * dt);
        }

        // never into the reef
        toImage(x, y, z, img2);
        const lim = limitAt(img2.u, img2.v, img2.d, f.len) - (f.clown ? 0.09 : marginOf(f, yaw));
        if (img2.d > lim) {
            const pull = (0.55 + f.speed) * dt;
            toImage(cur[o + X], cur[o + Y], cur[o + Z], img2);
            const prevLim = limitAt(img2.u, img2.v, img2.d, f.len) - (f.clown ? 0.09 : marginOf(f, yaw));
            toWorld(img2.u, img2.v, Math.max(1.2, Math.min(img2.d - (img2.d > prevLim - 0.05 ? pull : 0), img2.d)), w);
            x = w.x; y = w.y; z = w.z;
            if (f.state === TRAVEL && !f.clown && rng() < 0.04) pickTarget(f, false);
        }
        // calm centre: fish that stray are led back (crossings are wanted and far away)
        if (f.state !== CROSS && Math.abs(img2.u) < 0.5 && img2.v > -0.47 && aspect > 1 && !f.clown && f.state === HOVER) {
            f.state = TRAVEL; f.until = 6; pickTarget(f, false);
        }

        const beatAmp = beating ? 1 : clamp(f.speed / 0.22, 0.1, 0.55);
        const hz2 = clamp(1.5 * f.speed / f.len + (f.clown ? 1.6 : 0.55), 0.5, 4.2) * (f.flock ? 1.15 : 1);
        cur[o + X] = x; cur[o + Y] = y; cur[o + Z] = z;
        cur[o + YAW] = yaw;
        cur[o + PIT] = pit;
        cur[o + ROL] += (clamp(-f.yawRate * 0.09, -0.3, 0.3) + (f.clown ? Math.sin(time * 6 + f.seed * 30) * 0.09 : 0) - cur[o + ROL]) * Math.min(1, dt * 4);
        cur[o + PH] += TAU * hz2 * dt;
        cur[o + AMP] += (beatAmp - cur[o + AMP]) * Math.min(1, dt * 5);
        cur[o + BEND] += (clamp(f.yawRate * 0.17, -0.42, 0.42) - cur[o + BEND]) * Math.min(1, dt * 8);
        cur[o + PPH] += TAU * (f.clown ? 2.6 : f.speed < 0.1 ? 1.7 : 1.1) * dt * lively;
        cur[o + PAMP] += ((beating && f.speed > 0.2 ? 0.25 : 1) - cur[o + PAMP]) * Math.min(1, dt * 3);
        cur[o + FPH] += TAU * 1.4 * dt * lively;
    }

    function startCrossing() {
        nextCrossing = time + rand(75, 150);
        if (aspect < 1) return;
        const candidates = fish.filter((f) => !f.clown && !f.flock && !(f.pair && f.k === 1) && f.state !== CROSS);
        if (!candidates.length) return;
        const f = candidates[(rng() * candidates.length) | 0];
        const side = f.home.u < 0 ? 1 : -1;
        toWorld(side * aspect * 0.55, rand(-0.34, -0.12), rand(5.2, 6.4), w);
        f.tx = w.x; f.ty = w.y; f.tz = w.z;
        f.state = CROSS; f.until = 22;
    }

    // ----- school -------------------------------------------------------------------------------------
    const sp = new Float32Array(SCHOOL_MAX * 3);
    const sv = new Float32Array(SCHOOL_MAX * 3);
    const sHome = new Float32Array(SCHOOL_MAX * 3);
    const sSize = new Float32Array(SCHOOL_MAX);
    const sSeed = new Float32Array(SCHOOL_MAX);
    const sFace = new Float32Array(SCHOOL_MAX);
    const sCur = new Float64Array(SCHOOL_MAX * N);
    const sPrev = new Float64Array(SCHOOL_MAX * N);
    const sForce = new Float32Array(SCHOOL_MAX * 3);
    let parity = 0;
    const gridHead = new Int32Array(HASH + 1);
    const gridList = new Int32Array(SCHOOL_MAX);
    const gridKey = new Int32Array(SCHOOL_MAX);
    // the stream lies in the picture: centre, half length, height and thickness in image units
    const shape = { uc: 1.1, hu: 0.7, vc: 0.47, thick: 0.17, narrow: 0 };
    const sLayer = new Uint8Array(SCHOOL_MAX);
    const LAYER_DEPTH = [4.7, 6.9, 10.6];
    const LAYER_SPREAD = [0.45, 0.7, 1.1];
    const LAYER_LIFT = [-0.035, 0, 0.035];
    const waves = [
        { t: -100, ox: 0, oy: 0, oz: 0, turn: 0, speed: 3 },
        { t: -100, ox: 0, oy: 0, oz: 0, turn: 0, speed: 3 }
    ];
    let waveSlot = 0;
    let nextWave = 4;
    let heading = -1;
    let flipAt = 0;
    let flipWave = { t: -100, ox: 0, speed: 2.6 };
    let nextFlip = 55;
    let previousHeading = -1;

    let schoolInit = false;
    function seedSchool() {
        for (let i = 0; i < SCHOOL_MAX; i++) {
            // near fish (the detailed mesh), the main stream and a far veil
            const pick = rng();
            const layer = i < SCHOOL_HERO ? 0 : pick < 0.13 ? 0 : pick < 0.66 ? 1 : 2;
            sLayer[i] = layer;
            // a along the stream (-1 tail .. 1 head of the picture), b up, c towards and away
            let a = clamp((rng() + rng() + rng()) / 1.5 - 1 + 0.16 + (rng() - 0.5) * 0.4, -1, 1);
            if (layer === 0) a = rand(-0.4, 0.95);
            const b = clamp((rng() + rng() + rng()) / 1.5 - 1, -1, 1) * 1.25;
            const c = rng() * 2 - 1;
            sHome[i * 3] = a; sHome[i * 3 + 1] = b; sHome[i * 3 + 2] = c;
            sSize[i] = rand(1.14, 1.5);
            sSeed[i] = rng();
            sFace[i] = 0;
        }
    }

    function updateShape() {
        const narrow = clamp((1.6 - aspect) / 1.1, 0, 1);
        const k = aspect / (16 / 9);
        shape.narrow = narrow;
        shape.uc = lerp(1.13 * k, aspect * 0.42, narrow) + Math.sin(time * 0.043) * 0.07 * k;
        shape.hu = lerp(0.74 * k, aspect * 0.78, narrow);
        shape.vc = lerp(0.54, 0.29, narrow) + Math.sin(time * 0.061 + 2) * 0.035;
        shape.thick = lerp(0.235, 0.12, narrow) + Math.sin(time * 0.029) * 0.018;
    }

    const target = { x: 0, y: 0, z: 0 };
    function schoolTarget(i) {
        const a = sHome[i * 3], b = sHome[i * 3 + 1], c = sHome[i * 3 + 2];
        const layer = sLayer[i];
        const q = sSeed[i] * 40;
        // thin ragged tail to the left, full body further right
        const th = 0.07 + 0.93 * smooth(-1.05, 0.4, a) * (1 - 0.3 * smooth(0.7, 1.05, a));
        const u = shape.uc + shape.hu * a + Math.sin(time * 0.53 + q) * 0.022;
        const v = shape.vc + LAYER_LIFT[layer] + 0.12 * a + 0.04 * Math.sin(a * 2.7 + time * 0.13 + layer)
            + b * th * shape.thick + Math.sin(time * 0.41 + q * 1.7) * 0.016;
        const d = LAYER_DEPTH[layer] + shape.narrow * 2.6 + c * LAYER_SPREAD[layer] + Math.sin(time * 0.33 + q * 2.3) * 0.2;
        return toWorld(u, v, d, target);
    }

    function resetSchool() {
        updateShape();
        for (let i = 0; i < SCHOOL_MAX; i++) {
            const t = schoolTarget(i);
            sp[i * 3] = t.x + rand(-0.12, 0.12);
            sp[i * 3 + 1] = t.y + rand(-0.1, 0.1);
            sp[i * 3 + 2] = t.z + rand(-0.12, 0.12);
            sv[i * 3] = 0; sv[i * 3 + 1] = 0; sv[i * 3 + 2] = 0;
            sForce[i * 3] = 0; sForce[i * 3 + 1] = 0; sForce[i * 3 + 2] = 0;
            const o = i * N;
            sCur[o + X] = sp[i * 3]; sCur[o + Y] = sp[i * 3 + 1]; sCur[o + Z] = sp[i * 3 + 2];
            sCur[o + YAW] = heading * Math.PI / 2 + rand(-0.15, 0.15);
            sCur[o + PIT] = -0.04;
            sCur[o + PH] = rand(0, TAU); sCur[o + AMP] = 0.7;
            sCur[o + PPH] = rand(0, TAU); sCur[o + PAMP] = 0.35; sCur[o + FPH] = rand(0, TAU);
            for (let k = 0; k < N; k++) sPrev[o + k] = sCur[o + k];
        }
        schoolInit = true;
    }

    const cellKey = (ix, iy, iz) => (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (HASH - 1);

    function buildGrid(n) {
        gridHead.fill(0);
        for (let i = 0; i < n; i++) {
            const k = cellKey(Math.floor(sp[i * 3] / CELL), Math.floor(sp[i * 3 + 1] / CELL), Math.floor(sp[i * 3 + 2] / CELL));
            gridKey[i] = k;
            gridHead[k]++;
        }
        let sum = 0;
        for (let k = 0; k < HASH; k++) { sum += gridHead[k]; gridHead[k] = sum; }
        gridHead[HASH] = sum;
        for (let i = n - 1; i >= 0; i--) gridList[--gridHead[gridKey[i]]] = i;
    }

    function startWave(strength) {
        const n = SCHOOL_COUNT[tier];
        const i = (rng() * n) | 0;
        waveSlot = 1 - waveSlot;
        const wv = waves[waveSlot];
        wv.t = time;
        wv.ox = sp[i * 3]; wv.oy = sp[i * 3 + 1]; wv.oz = sp[i * 3 + 2];
        wv.turn = (rng() < 0.5 ? -1 : 1) * strength;
        wv.speed = rand(2.4, 3.8);
        emit('school-turn');
    }

    const seen = new Int32Array(27);
    function stepSchool(dt, lively) {
        const n = SCHOOL_COUNT[tier];
        updateShape();
        if (time > nextWave) { nextWave = time + rand(5, 13) / lively; startWave(rand(0.5, 1.15)); }
        if (time > nextFlip) {
            // the whole school turns round, one after the other
            nextFlip = time + (heading < 0 ? rand(14, 24) : rand(55, 100));
            previousHeading = heading;
            heading = -heading;
            flipAt = time;
            const i = (rng() * n) | 0;
            flipWave.t = flipAt; flipWave.ox = sp[i * 3]; flipWave.speed = 2.4;
            emit('school-turn');
        }
        buildGrid(n);
        parity = 1 - parity;
        for (let i = 0; i < n; i++) {
            const i3 = i * 3, o = i * N;
            const x = sp[i3], y = sp[i3 + 1], z = sp[i3 + 2];
            const size = sSize[i];
            const t = schoolTarget(i);
            let fx = (t.x - x) * 0.7, fy = (t.y - y) * 0.7, fz = (t.z - z) * 0.55;
            // keeping apart and in step: recomputed for every second fish per step, the other keeps its value
            if ((i & 1) === parity) {
                let sx = 0, sy = 0, sz = 0, avx = 0, avy = 0, avz = 0, count = 0;
                const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL);
                let used = 0;
                for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
                    const k = cellKey(cx + ox, cy + oy, cz + oz);
                    let dup = false;
                    for (let s = 0; s < used; s++) if (seen[s] === k) { dup = true; break; }
                    if (dup) continue;
                    seen[used++] = k;
                    const end = gridHead[k + 1];
                    for (let g = gridHead[k]; g < end; g++) {
                        const j = gridList[g];
                        if (j === i) continue;
                        const j3 = j * 3;
                        const ex = x - sp[j3], ey = y - sp[j3 + 1], ez = z - sp[j3 + 2];
                        // flat ellipsoid: neighbours above each other may come closer than nose to tail
                        const e2 = ex * ex * 0.62 + ey * ey * 1.5 + ez * ez * 0.9;
                        if (e2 > CELL * CELL) continue;
                        avx += sv[j3]; avy += sv[j3 + 1]; avz += sv[j3 + 2]; count++;
                        const min = 0.1 * (size + sSize[j]);
                        if (e2 < min * min) {
                            const e = Math.sqrt(e2) + 1e-4;
                            const push = (min - e) / min / e;
                            sx += ex * push; sy += ey * push; sz += ez * push;
                        }
                    }
                }
                let gx = sx * 2.4, gy = sy * 2.8, gz = sz * 2.4;
                if (count) {
                    gx += (avx / count - sv[i3]) * 1.6; gy += (avy / count - sv[i3 + 1]) * 1.6; gz += (avz / count - sv[i3 + 2]) * 1.6;
                }
                sForce[i3] = gx; sForce[i3 + 1] = gy; sForce[i3 + 2] = gz;
            }
            fx += sForce[i3]; fy += sForce[i3 + 1]; fz += sForce[i3 + 2];

            // large hunters open a hole that closes again
            let scare = 0;
            for (let b = 0; b < bigs.length; b++) {
                const a = bigs[b];
                if (!a.active) continue;
                const ex = x - a.x, ey = y - a.y, ez = z - a.z;
                // stretched along the body of the animal
                const along = ex * a.dx + ey * a.dy + ez * a.dz;
                const half = a.len * 0.45;
                const c = clamp(along, -half, half);
                const qx = ex - a.dx * c, qy = ey - a.dy * c, qz = ez - a.dz * c;
                const e = len3(qx, qy, qz) + 1e-4;
                const radius = 0.55 + a.len * 0.33;
                if (e < radius) {
                    const push = (1 - e / radius) * 7 / e;
                    fx += qx * push; fy += qy * push; fz += qz * push * 0.6;
                    scare = Math.max(scare, 1 - e / radius);
                }
            }

            // turning waves
            let turn = 0;
            for (let k = 0; k < 2; k++) {
                const wv = waves[k];
                const age = time - wv.t - len3(x - wv.ox, y - wv.oy, z - wv.oz) / wv.speed;
                if (age > 0 && age < 2.6) turn += wv.turn * smooth(0, 0.35, age) * (1 - smooth(0.8, 2.6, age));
            }
            const flipAge = time - flipWave.t - Math.abs(x - flipWave.ox) / flipWave.speed - sSeed[i] * 0.3;
            const face = flipAge > 0 ? heading : previousHeading;
            sFace[i] += (face - sFace[i]) * Math.min(1, dt * 2.4);

            // wished drift: the turning fish move where they point
            // everybody heads the same way, give or take a dozen degrees
            const baseYaw = (face < 0 ? -Math.PI / 2 : Math.PI / 2) - face * 0.1 + turn + (((sSeed[i] * 17.13) % 1) - 0.5) * 0.42
                + Math.sin(time * 0.21 + sHome[i3] * 2.2) * 0.16 + Math.sin(time * 0.9 + sSeed[i] * 40) * 0.05;
            fx += (Math.sin(baseYaw) * 0.05 - sv[i3]) * 0.9 + Math.sin(baseYaw) * Math.abs(turn) * 0.45;
            fz += (Math.cos(baseYaw) * 0.05 - sv[i3 + 2]) * 0.9 + Math.cos(baseYaw) * Math.abs(turn) * 0.45;
            fy += -sv[i3 + 1] * 0.9;

            sv[i3] += fx * dt; sv[i3 + 1] += fy * dt; sv[i3 + 2] += fz * dt;
            const max = 0.42 + scare * 1.3;
            const speed = len3(sv[i3], sv[i3 + 1], sv[i3 + 2]);
            if (speed > max) { const k = max / speed; sv[i3] *= k; sv[i3 + 1] *= k; sv[i3 + 2] *= k; }
            sp[i3] += sv[i3] * dt; sp[i3 + 1] += sv[i3 + 1] * dt; sp[i3 + 2] += sv[i3 + 2] * dt;

            // Swimming direction through the water: own drift plus the current the school stands against.
            const stream = 0.42;
            const wx = sv[i3] + Math.sin(baseYaw) * stream;
            const wy = sv[i3 + 1] - 0.012 + (((sSeed[i] * 29.71) % 1) - 0.5) * 0.09;
            const wz = sv[i3 + 2] + Math.cos(baseYaw) * stream;
            const yaw = sCur[o + YAW];
            const dy = wrapAngle(Math.atan2(wx, wz) - yaw);
            const rate = clamp(dy * 4.5, -4.6, 4.6);
            const u = len3(wx, wy, wz);
            sCur[o + X] = sp[i3]; sCur[o + Y] = sp[i3 + 1]; sCur[o + Z] = sp[i3 + 2];
            sCur[o + YAW] = wrapAngle(yaw + rate * dt);
            sCur[o + PIT] += (clamp(Math.atan2(wy, len3(wx, 0, wz)), -0.45, 0.45) - sCur[o + PIT]) * Math.min(1, dt * 3);
            sCur[o + ROL] += (clamp(-rate * 0.19, -0.6, 0.6) + Math.sin(time * 0.7 + sSeed[i] * 60) * 0.07
                + Math.max(0, Math.sin(time * 0.55 - x * 1.1 - y * 0.7 + sSeed[i] * 2.5) - 0.55) * 1.3 - sCur[o + ROL]) * Math.min(1, dt * 5);
            const len = 0.2 * size;
            const hz = clamp(1.35 * u / len, 1.6, 6.5) * lively * (0.82 + 0.36 * ((sSeed[i] * 7.77) % 1));
            sCur[o + PH] += TAU * hz * dt;
            const amp = 0.55 + clamp((u - 0.35) * 1.4, 0, 0.45) + Math.abs(rate) * 0.05;
            sCur[o + AMP] += (amp - sCur[o + AMP]) * Math.min(1, dt * 4);
            sCur[o + BEND] += (clamp(rate * 0.085, -0.34, 0.34) - sCur[o + BEND]) * Math.min(1, dt * 9);
            sCur[o + PPH] += TAU * 1.3 * dt;
            sCur[o + FPH] += TAU * 1.6 * dt;
        }
    }

    // ----- large animals ------------------------------------------------------------------------------
    function makeBig(slot) {
        return {
            slot, id: null, active: false, wait: 0, s: 0, length: 1, len: 1, speed: 0.5, seed: 0,
            path: new Float32Array(PATH_SAMPLES * 3), arc: new Float32Array(PATH_SAMPLES), cursor: 0,
            x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, yawRate: 0, glide: 0, glideNext: 4, announced: false,
            cur: new Float64Array(N), prev: new Float64Array(N)
        };
    }
    const bigs = [makeBig(0), makeBig(1), makeBig(2)];
    const rotation = ['manta', 'turtle', 'shark-reef', 'shark-hammer'];
    let rotationAt = 1;
    let whaleIn = firstWhaleDelay;
    let emptyFor = 0;

    function makeRoute(a, id, route) {
        const spec = BIG[id];
        a.len = lengthOf(id) * spec.scale;
        if (id === 'whale-shark') a.len = rand(12, 14);
        // narrow windows: nobody may fill the whole width
        a.len *= clamp(aspect / 1.35, 0.46, 1);
        const halfSize = a.len * Math.max(spec.halfWidth, 0.4);
        const pts = route.map(([f, v, d]) => {
            let u = f * aspect;
            // beyond the frame edge add the animal's own size, so it enters and leaves completely
            if (Math.abs(f) > 1) u += Math.sign(f) * halfSize * 0.8 / (d * TAN);
            // stay clear of reef surfaces that are about as far away as the animal
            let vv = v;
            const r = halfSize / (d * TAN);
            for (let i = 0; i < 16; i++) {
                const surf = reef.near(u, vv - r * 0.35, r, r * 0.3);
                if (!Number.isFinite(surf) || d - halfSize > surf + 3 || d + halfSize * 0.5 < surf) break;
                vv += 0.05;
            }
            const p = toWorld(u, vv + (rng() - 0.5) * 0.04, d * rand(0.97, 1.03), { x: 0, y: 0, z: 0 });
            return [p.x, p.y, p.z];
        });
        const segs = pts.length - 1;
        const at = (i) => pts[clamp(i, 0, segs)];
        let length = 0;
        for (let s = 0; s < PATH_SAMPLES; s++) {
            const g = (s / (PATH_SAMPLES - 1)) * segs;
            const i = Math.min(segs - 1, g | 0);
            const t = g - i;
            const p0 = i > 0 ? at(i - 1) : at(0).map((c, k) => 2 * c - at(1)[k]);
            const p3 = i + 2 <= segs ? at(i + 2) : at(segs).map((c, k) => 2 * c - at(segs - 1)[k]);
            for (let k = 0; k < 3; k++) a.path[s * 3 + k] = catmull(p0[k], at(i)[k], at(i + 1)[k], p3[k], t);
            if (s) length += Math.hypot(a.path[s * 3] - a.path[s * 3 - 3], a.path[s * 3 + 1] - a.path[s * 3 - 2], a.path[s * 3 + 2] - a.path[s * 3 - 1]);
            a.arc[s] = length;
        }
        a.id = id;
        a.length = length;
        a.speed = spec.speed * rand(0.9, 1.1);
        a.s = 0;
        a.cursor = 0;
        a.seed = rng();
        a.active = true;
        a.announced = false;
        a.segs = segs;
        a.glide = 0;
        a.glideNext = rand(5, 10);
    }

    const pathPoint = { x: 0, y: 0, z: 0 };
    function pathAt(a, s) {
        let i = a.cursor;
        while (i > 0 && a.arc[i] > s) i--;
        while (i < PATH_SAMPLES - 2 && a.arc[i + 1] < s) i++;
        a.cursor = i;
        const t = (s - a.arc[i]) / Math.max(1e-5, a.arc[i + 1] - a.arc[i]);
        const p = a.path, j = i * 3;
        pathPoint.x = p[j] + (p[j + 3] - p[j]) * t;
        pathPoint.y = p[j + 1] + (p[j + 4] - p[j + 1]) * t;
        pathPoint.z = p[j + 2] + (p[j + 5] - p[j + 2]) * t;
        return pathPoint;
    }

    function poseBig(a, dt, lively) {
        const look = Math.max(0.3, a.len * 0.35);
        const p = pathAt(a, a.s);
        a.x = p.x; a.y = p.y; a.z = p.z;
        const p1 = pathAt(a, a.s + look);
        const fx = p1.x, fy = p1.y, fz = p1.z;
        const p0 = pathAt(a, a.s - look);
        let dx = fx - p0.x, dy = fy - p0.y, dz = fz - p0.z;
        const l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
        a.dx = dx; a.dy = dy; a.dz = dz;
        const yaw = Math.atan2(dx, dz);
        const rate = dt > 0 ? wrapAngle(yaw - a.cur[YAW]) / dt : 0;
        a.yawRate += (rate - a.yawRate) * (dt > 0 ? Math.min(1, dt * 1.5) : 1);
        const c = a.cur;
        c[X] = a.x; c[Y] = a.y; c[Z] = a.z;
        c[YAW] = yaw;
        c[PIT] = clamp(Math.asin(dy), -0.5, 0.5);
        const shark = a.id !== 'manta' && a.id !== 'turtle';
        const bankGain = a.id === 'manta' ? 2.6 : a.id === 'turtle' ? 1.4 : 0.8;
        // seen from below, a manta banks to show its whole underside; a turtle tips its shell towards us
        const lean = a.id === 'manta' ? 0.95 : a.id === 'turtle' ? -0.6 : 0;
        const toCamera = (-Math.cos(yaw) * a.x + Math.sin(yaw) * a.z) / (Math.hypot(a.x, a.y, a.z) || 1);
        c[ROL] = clamp(-a.yawRate * bankGain, -0.4, 0.4) + lean * toCamera
            + Math.sin(time * 0.37 + a.seed * 10) * (shark ? 0.025 : 0.06);

        // beat frequency follows the speed through the water; manta and turtle have glide pauses
        a.glideNext -= dt;
        if (a.glideNext <= 0) {
            if (a.glide > 0.5) { a.glide = 0; a.glideNext = rand(7, 16); }
            else { a.glide = 1; a.glideNext = a.id === 'whale-shark' ? rand(3, 6) : rand(2.5, 5); }
        }
        const v = a.speed * lively;
        let hz, amp;
        if (a.id === 'manta') { hz = clamp(0.36 * v, 0.14, 0.34); amp = a.glide ? 0.16 : 1; }
        else if (a.id === 'turtle') { hz = clamp(0.95 * v, 0.28, 0.55); amp = a.glide ? 0.1 : 1; }
        else { hz = clamp(1.5 * v / a.len, 0.13, 1.2); amp = a.glide && a.id !== 'whale-shark' ? 0.3 : 1; }
        c[PH] += TAU * hz * dt;
        c[AMP] += (amp - c[AMP]) * Math.min(1, dt * 0.9);
        c[BEND] = clamp(a.yawRate * a.len / Math.max(v, 0.2) * 0.32, -0.3, 0.3);
        c[PPH] += TAU * 0.11 * dt;
        c[PAMP] = 1;
        c[FPH] += TAU * 0.5 * dt;
    }

    function startBig(a, id, route, at) {
        makeRoute(a, id, route);
        a.s = at !== undefined ? a.arc[Math.round((at / a.segs) * (PATH_SAMPLES - 1))] : 0;
        a.cur[YAW] = 0; a.cur[PH] = id === 'manta' ? 1.0 : rand(0, TAU); a.cur[AMP] = 1; a.cur[PPH] = 0; a.cur[FPH] = 0;
        // a few metres of history so that the first pose already banks correctly
        poseBig(a, 0, 1);
        a.cur[YAW] = Math.atan2(a.dx, a.dz);
        a.yawRate = 0;
        poseBig(a, 0, 1);
        a.prev.set(a.cur);
    }

    function stepDirector(dt, lively) {
        if (bigs[2].active === false) {
            whaleIn -= dt;
            if (whaleIn <= 0) {
                startBig(bigs[2], 'whale-shark', ROUTES['whale-shark'][(rng() * 2) | 0]);
            }
        }
        // never an empty sea for long: if nothing large has been in sight, the next one comes at once
        let inSight = false;
        for (let i = 0; i < 3; i++) {
            const a = bigs[i];
            if (!a.active) continue;
            toImage(a.x, a.y, a.z, img);
            if (Math.abs(img.u) < aspect && Math.abs(img.v) < 1 && img.d < 21) inSight = true;
        }
        emptyFor = inSight ? 0 : emptyFor + dt;
        if (emptyFor > 4) { if (!bigs[1].active && tier !== 'low') bigs[1].wait = 0; }
        for (let i = 0; i < 3; i++) {
            const a = bigs[i];
            if (!a.active) {
                if (i === 2 || (i === 1 && tier === 'low')) continue;
                a.wait -= dt;
                if (a.wait > 0) continue;
                const other = bigs[1 - i];
                let id = rotation[rotationAt % rotation.length];
                if (other.active && other.id === id) id = rotation[++rotationAt % rotation.length];
                rotationAt++;
                const routes = ROUTES[id];
                startBig(a, id, routes[(rng() * routes.length) | 0]);
                continue;
            }
            a.s += a.speed * lively * dt * (a.glide ? 0.86 : 1);
            if (a.s >= a.length) {
                a.active = false;
                if (i === 2) whaleIn = rand(240, 420);
                else a.wait = i === 0 ? 0 : rand(2, 14);
                continue;
            }
            poseBig(a, dt, lively);
            if (!a.announced) {
                toImage(a.x, a.y, a.z, img);
                if (i === 2) {
                    if (Math.abs(img.u) < aspect) { a.announced = true; emit('whale-pass'); }
                } else if (img.d < 8 && Math.abs(img.u) < aspect) { a.announced = true; emit('big-pass'); }
            }
        }
    }

    function resetDirector() {
        startBig(bigs[0], 'manta', ROUTES.manta[0], 1);
        rotationAt = 1;
        if (tier !== 'low') startBig(bigs[1], 'shark-reef', ROUTES['shark-reef'][0], 1);
        else bigs[1].active = false;
        bigs[0].wait = 0; bigs[1].wait = 6;
    }

    // ----- loop ---------------------------------------------------------------------------------------
    function step(wantEnergy) {
        time += STEP;
        energy += (wantEnergy - energy) * Math.min(1, STEP / 1.5);
        const lively = 1 + 0.35 * energy;
        prev.set(cur);
        sPrev.set(sCur);
        for (let i = 0; i < 3; i++) bigs[i].prev.set(bigs[i].cur);
        stepDirector(STEP, lively);
        updateFlocks(STEP);
        for (let i = 0; i < fish.length; i++) stepFish(fish[i], i * N, i, STEP, lively);
        if (time > nextCrossing) startCrossing();
        stepSchool(STEP, lively);
    }

    function write(alpha) {
        for (const id in groups) groups[id].count = 0;
        for (let i = 0; i < fish.length; i++) {
            const f = fish[i], g = groups[f.id];
            writeInstance(g, g.count++, prev, cur, i * N, alpha, f.scale, f.seed);
        }
        for (let i = 0; i < 3; i++) {
            const a = bigs[i];
            if (!a.active) continue;
            const g = groups[a.id];
            if (g.count >= g.capacity) continue;
            writeInstance(g, g.count++, a.prev, a.cur, 0, alpha, a.len, a.seed);
        }
        const n = SCHOOL_COUNT[tier];
        for (let i = 0; i < n; i++) {
            const g = i < SCHOOL_HERO ? groups.scad : groups['scad-lod'];
            writeInstance(g, g.count++, sPrev, sCur, i * N, alpha, 0.2 * sSize[i], sSeed[i]);
        }
    }

    // Window changes (a phone keyboard, a dragged edge) keep the sea as it is: reef fish move with their
    // plate, the school with its place in the picture, large animals stay on their routes.
    function remember() {
        updateShape();
        const school = new Float32Array(SCHOOL_MAX * 3);
        for (let i = 0; i < SCHOOL_MAX; i++) {
            const t = schoolTarget(i);
            school[i * 3] = t.x; school[i * 3 + 1] = t.y; school[i * 3 + 2] = t.z;
        }
        const reefFish = fish.map((f, i) => {
            toImage(cur[i * N], cur[i * N + 1], cur[i * N + 2], img);
            const plate = f.home ? f.home.plate : 'reef-left';
            const p = reef.unplace(plate, img.u, img.v, { u: 0, v: 0 });
            return { plate, u: p.u, v: p.v, d: img.d };
        });
        return { school, reefFish, reefScale };
    }

    function follow(before) {
        updateShape();
        for (let i = 0; i < SCHOOL_MAX; i++) {
            const t = schoolTarget(i), i3 = i * 3, o = i * N;
            const dx = t.x - before.school[i3], dy = t.y - before.school[i3 + 1], dz = t.z - before.school[i3 + 2];
            sp[i3] += dx; sp[i3 + 1] += dy; sp[i3 + 2] += dz;
            sCur[o + X] = sp[i3]; sCur[o + Y] = sp[i3 + 1]; sCur[o + Z] = sp[i3 + 2];
            for (let k = 0; k < N; k++) sPrev[o + k] = sCur[o + k];
        }
        const resize = (0.45 + 0.55 * reefScale) / (0.45 + 0.55 * before.reefScale);
        fish.forEach((f, i) => {
            const was = before.reefFish[i], o = i * N;
            f.len *= resize; f.scale = f.len;
            reef.place(was.plate, was.u, was.v, img);
            toWorld(clamp(img.u, -aspect + 0.07, aspect - 0.07), clamp(img.v, -0.93, 0.8), was.d, w);
            cur[o + X] = w.x; cur[o + Y] = w.y; cur[o + Z] = w.z;
            clampIntoReef(f, o);
            for (let k = 0; k < N; k++) prev[o + k] = cur[o + k];
            if (f.state === CROSS) f.state = TRAVEL;
            if (f.home) pickTarget(f, false);
        });
        updateFlocks(0);
    }

    function reset() {
        fish = [];
        updateAnemone();
        buildFish();
        updateFlocks(0);
        resetDirector();
        resetSchool();
    }

    seedSchool();
    sFace.fill(-1);
    nextCrossing = rand(40, 80);
    reset();
    write(1);

    return {
        groups,
        get time() { return time; },
        get tier() { return tier; },
        reef,
        /** Advances by a frame time and writes the interpolated instance data. */
        advance(dt, input) {
            const p = input && input.pointer;
            pointer.active = !!p && p.active !== false && (Number.isFinite(p.u) || Number.isFinite(p.x));
            if (pointer.active) {
                pointer.u = Number.isFinite(p.u) ? p.u : (p.x * 2 - 1) * aspect;
                pointer.v = Number.isFinite(p.v) ? p.v : 1 - p.y * 2;
            }
            const e = clamp((input && input.energy) || 0, 0, 1);
            acc += clamp(dt, 0, 0.25);
            let steps = 0;
            while (acc >= STEP && steps++ < 8) { step(e); acc -= STEP; }
            write(clamp(acc / STEP, 0, 1));
        },
        setView(view) {
            const a = view.aspect || aspect;
            const scale = view.reefScale || 1;
            const changed = Math.abs(a - aspect) > 0.002 || scale !== reefScale;
            // a resize in the very first moment simply composes the picture anew
            const fresh = time < 1 && (Math.abs(a - aspect) / aspect > 0.08 || scale !== reefScale);
            const before = changed && !fresh ? remember() : null;
            aspect = a;
            reefScale = scale;
            anchors = view.anchors || null;
            reef.setView(aspect, reefScale, anchors);
            updateAnemone();
            if (fresh) reset();
            else if (before) follow(before);
            if (changed) write(1);
        },
        setTier(next) {
            if (!SCHOOL_COUNT[next] || next === tier) return;
            tier = next;
            buildFish();
            if (tier === 'low') bigs[1].active = false;
            else bigs[1].wait = Math.min(bigs[1].wait, 3);
            write(1);
        },
        /** read only snapshot for tests */
        inspect() {
            return {
                time,
                aspect,
                reefFish: fish.map((f, i) => ({ id: f.id, len: f.len, clown: !!f.clown, state: f.state, x: cur[i * N], y: cur[i * N + 1], z: cur[i * N + 2] })),
                school: { n: SCHOOL_COUNT[tier], pos: sp, size: sSize, shape },
                big: bigs.filter((a) => a.active).map((a) => ({ id: a.id, slot: a.slot, len: a.len, x: a.x, y: a.y, z: a.z })),
                whaleIn
            };
        },
        ready: () => schoolInit
    };
}
