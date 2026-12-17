/* Aura Drift - spline tracks, chunk addressing, surface zones and validation. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const GRID = 64;

    const BIOMES = {
        alpine: { ground: '#2f4034', groundAlt: '#3b5140', edge: '#6b7a5a', road: '#30343a', line: '#d8d2bc', accent: '#9fd3ff', night: false, weather: 'fog', base: 'asphalt', runoff: 'gravel' },
        desert: { ground: '#a8763f', groundAlt: '#c08c4d', edge: '#e0b878', road: '#3a3632', line: '#efe0b8', accent: '#ffcf6b', night: false, weather: 'heat', base: 'asphalt', runoff: 'sand' },
        harbour: { ground: '#202a38', groundAlt: '#293648', edge: '#3d4a5d', road: '#242a33', line: '#8bb6d8', accent: '#4ad8ff', night: true, weather: 'rain', base: 'wet', runoff: 'wet' },
        salt: { ground: '#d6d8cf', groundAlt: '#e6e8df', edge: '#f2f3ea', road: '#b9bcb2', line: '#f7f5e9', accent: '#ffffff', night: false, weather: 'glare', base: 'salt', runoff: 'salt' },
        forest: { ground: '#243b2b', groundAlt: '#2e4a34', edge: '#4a6040', road: '#343632', line: '#cdd4b3', accent: '#a8e08a', night: false, weather: 'mist', base: 'mud', runoff: 'gravel' },
        industry: { ground: '#34383c', groundAlt: '#3f4449', edge: '#596067', road: '#2c2f33', line: '#e3c15a', accent: '#ff9d4a', night: true, weather: 'sparks', base: 'asphalt', runoff: 'gravel' },
        glacier: { ground: '#3b4a5c', groundAlt: '#4a5c72', edge: '#7f9db8', road: '#333c48', line: '#cfe4f6', accent: '#8ce9ff', night: true, weather: 'snow', base: 'asphalt', runoff: 'snow' },
        metro: { ground: '#2a2d33', groundAlt: '#343841', edge: '#4d525c', road: '#262930', line: '#d8dde6', accent: '#ff5ec4', night: true, weather: 'rain', base: 'asphalt', runoff: 'wet' }
    };
    AD.BIOMES = BIOMES;

    /* Every circuit is authored: `path.v` is the control polygon of corner vertices [x, y, radius] in metres
       (see AD.layoutPath), so each corner has an exact radius and the curvature is continuous. A manifest
       without `path` falls back to radial harmonics (AD.trackPoints), which keeps every generated loop
       simple. `hills` adds smooth C2 elevation crests [{ at, length, height }] and sits on straights or
       gentle bends only, never in a hairpin; steep crests (large height / length^2) launch fast cars
       airborne as the road drops away downhill. */
    AD.TRACKS = [
        {
            id: 'alpenpass', name: 'Alpenpass', seed: 1101,
            /* Serpentines: two climbing hairpin pairs up one side, a ridge with two S-bends, and the way back down over three more hairpins. */
            path: { v: [
                [0, 0, 26], [0, 95, 26], [-81, 95, 95], [-178, 146, 95],
                [-261, 146, 28], [-261, 241, 28], [-177, 241, 95], [-81, 292, 95],
                [0, 292, 26], [0, 387, 26], [-81, 387, 95], [-177, 438, 95],
                [-282, 438, 110], [-378, 504, 110], [-873, 504, 90], [-873, 256, 26],
                [-793, 256, 100], [-695, 208, 100], [-615, 208, 26], [-615, 119, 26],
                [-695, 119, 100], [-793, 71, 100], [-873, 71, 26], [-873, -18, 26],
                [-774, -18, 420], [-661, 0, 420]
            ] },
            width: 22, laps: 2, biome: 'alpine',
            zones: [{ from: 0.18, to: 0.235, side: 1, type: 'gravel' }, { from: 0.8, to: 0.86, side: -1, type: 'wet' }],
            hills: [
                { at: 0.157, length: 155, height: 10.5 },
                { at: 0.492, length: 300, height: 15.5 },
                { at: 0.779, length: 165, height: 11 },
                { at: 0.872, length: 150, height: 10 }
            ]
        },
        {
            id: 'wuesten-canyon', name: 'Wüsten-Canyon', seed: 2202,
            /* Fast sweepers around the dunes and the canyon: a tight left and right hairpin back to back. */
            path: { v: [
                [-44.4, 0, 114], [458.8, 0, 26.6], [458.8, 74, 26.6], [148, 74, 28],
                [148, 148, 28], [318.2, 214.6, 114], [481, 140.6, 114], [666, 148, 114],
                [828.8, 384.8, 64.8], [802.9, 473.6, 39.7], [699.3, 481, 27.7], [673.4, 562.4, 45.3],
                [473.6, 518, 114], [310.8, 592, 114], [133.2, 540.2, 114], [-125.8, 414.4, 114]
            ] },
            width: 28, laps: 2, biome: 'desert',
            zones: [{ from: 0.19, to: 0.255, side: -1, type: 'sand' }, { from: 0.3, to: 0.36, side: 1, type: 'sand' }],
            hills: [
                { at: 0.173, length: 160, height: 10.5 },
                { at: 0.408, length: 320, height: 15 },
                { at: 0.559, length: 155, height: 10.5 },
                { at: 0.887, length: 180, height: 10 }
            ]
        },
        {
            id: 'neon-hafen', name: 'Neon-Hafen', seed: 3303,
            /* Dock grid: 90 degree quay corners, stepped chicanes and five inlet hairpins. */
            path: { v: [
                [576, 282, 30], [576, 188, 30], [906, 188, 30], [906, 282, 30],
                [741, 282, 30], [741, 376, 30], [659, 376, 30], [659, 470, 30],
                [576, 470, 30], [576, 564, 30], [659, 564, 30], [659, 659, 30],
                [247, 659, 30], [247, 470, 30], [165, 470, 30], [165, 564, 30],
                [-137, 564, 30], [-137, 282, 30]
            ] },
            width: 20, laps: 2, biome: 'harbour',
            zones: [{ from: 0.1, to: 0.55, side: 0, type: 'wet' }, { from: 0.225, to: 0.29, side: -1, type: 'gravel' }, { from: 0.66, to: 0.715, side: 1, type: 'gravel' }],
            hills: []
        },
        {
            id: 'salzsee', name: 'Salzsee', seed: 4404,
            /* Drift sweepers in series, a long start/finish straight and a hairpin at the tip of the loop. */
            path: { v: [
                [0, 0, 90], [-96, 232, 90], [10, 371, 90], [-187, 846, 90],
                [-365, 870, 90], [-465, 1111, 30], [-544, 862, 90], [-425, 733, 90],
                [-580, 242, 90], [-756, 203, 90], [-831, -36, 90]
            ] },
            width: 34, laps: 2, biome: 'salt',
            zones: [],
            hills: []
        },
        {
            id: 'wald-rallye', name: 'Wald-Rallye', seed: 5505,
            /* Constant left-right flow between the trees with a single hairpin. */
            path: { v: [
                [0, 0, 85], [87.4, 104.2, 75], [223.9, 67.7, 65], [292.8, 187, 90],
                [625.1, 245.6, 70], [667.2, 361.3, 60], [804.3, 361.3, 50], [777.2, 514.9, 80],
                [823, 594.1, 28], [746.9, 638, 28], [647.4, 465.8, 90], [282.9, 465.8, 70],
                [147.6, 330.5, 65], [-37.4, 416.7, 60], [-127.9, 260.1, 80], [-346.6, 241, 70],
                [-459, 0, 100]
            ] },
            width: 22, laps: 2, biome: 'forest',
            zones: [{ from: 0.1, to: 0.6, side: 0, type: 'mud' }],
            hills: [
                { at: 0.224, length: 145, height: 9.5 },
                { at: 0.568, length: 220, height: 11.5 },
                { at: 0.827, length: 125, height: 8.2 },
                { at: 0.898, length: 140, height: 9.5 }
            ]
        },
        {
            id: 'industrie-ring', name: 'Industrie-Ring', seed: 6606,
            /* Stop-and-go between the halls: 90 degree corners, steps and U-turns. */
            path: { v: [
                [208, 624, 34], [208, 520, 34], [104, 520, 34], [104, 104, 34],
                [416, 104, 34], [416, 0, 34], [520, 0, 34], [520, 104, 34],
                [624, 104, 34], [624, 208, 34], [728, 208, 34], [728, 104, 34],
                [936, 104, 34], [936, 208, 34], [1040, 208, 34], [1040, 312, 34],
                [936, 312, 34], [936, 416, 34], [1040, 416, 34], [1040, 520, 34],
                [936, 520, 34], [936, 624, 34]
            ] },
            width: 25, laps: 2, biome: 'industry',
            zones: [{ from: 0.395, to: 0.46, side: -1, type: 'gravel' }],
            hills: [
                { at: 0.25, length: 160, height: 10 },
                { at: 0.929, length: 155, height: 10 }
            ]
        },
        {
            id: 'gletscherpass', name: 'Gletscherpass', seed: 7707,
            /* Medium serpentines up the valley and back, hairpins at both ends. */
            path: { v: [
                [509, 78, 80], [689, -78, 80], [1028, 78, 80], [1208, -78, 80],
                [1452, -23, 32], [1452, 87, 32], [1208, 32, 80], [1028, 189, 80],
                [689, 32, 80], [509, 189, 80], [350, 138, 110], [191, 221, 110],
                [0, 184, 32], [0, 0, 32]
            ] },
            width: 24, laps: 2, biome: 'glacier',
            zones: [{ from: 0.1, to: 0.37, side: 0, type: 'snow' }, { from: 0.375, to: 0.44, side: -1, type: 'ice' }, { from: 0.865, to: 0.945, side: -1, type: 'ice' }],
            hills: [
                { at: 0.204, length: 150, height: 9.5 },
                { at: 0.353, length: 155, height: 10.5 },
                { at: 0.451, length: 130, height: 8.5 },
                { at: 0.611, length: 150, height: 10 }
            ]
        },
        {
            id: 'metropolis', name: 'Metropolis-Ring', seed: 8808,
            /* City grid: 90 degree street corners, a long boulevard and a roundabout-like sweeper. */
            path: { v: [
                [727, 0, 34.3], [727, 91, 31], [818, 91, 34.3], [818, 455, 32.6],
                [909, 455, 32.6], [909, 636, 66], [727, 636, 66], [727, 455, 38],
                [273, 455, 34.3], [273, 364, 31], [182, 364, 34.3], [182, 636, 32.6],
                [91, 636, 32.6], [91, 273, 32.6], [0, 273, 32.6], [0, 91, 34.3],
                [91, 91, 31], [91, 0, 34.3]
            ] },
            width: 26, laps: 2, biome: 'metro',
            zones: [{ from: 0.45, to: 0.62, side: 0, type: 'wet' }],
            hills: []
        }
    ];

    AD.trackById = id => AD.TRACKS.find(t => t.id === id) || AD.TRACKS[0];

    AD.trackPoints = function (manifest) {
        if (manifest.path) return AD.layoutPath(manifest.path, 10).points;
        const count = 28;
        const points = [];
        for (let i = 0; i < count; i++) {
            const a = i / count * Math.PI * 2;
            let r = 1;
            for (const h of manifest.harmonics || []) r += h.amp * Math.cos(h.k * a + h.phase);
            const radius = manifest.radius * clamp(r, 0.62, 1.38);
            points.push([Math.cos(a) * radius, Math.sin(a) * radius * manifest.aspect]);
        }
        return points;
    };

    /* Authored layouts are a closed polygon of corner vertices [x, y, radius] in metres. Every vertex is
       rounded with a clothoid spiral, a circular arc of the given radius and a second spiral, so the
       curvature rises and falls linearly: the centreline is C2 smooth, the radius at every corner is exact
       and the loop closes by construction. A U-turn is two vertices (two 90 degree corners). The edge from
       the last vertex to the first one carries the start line, at the middle of its straight part.
       Returns { points, kappa (signed, 1/m, left turns positive), length, vertices } sampled every
       `spacing` metres, centred on its bounding box. */
    const PATH_STEP = 0.5;
    function spiralLength(radius, theta, factor) {
        return Math.min(clamp(radius * (factor || 0.55), 10, 46), 0.9 * theta * radius);
    }
    /* One rounded corner in its own frame: enters at the origin heading +x and turns left by theta. */
    function cornerLocal(theta, radius, spiral) {
        const k = 1 / radius, hold = theta * radius - spiral, total = 2 * spiral + hold;
        const n = Math.max(2, Math.ceil(total / PATH_STEP)), ds = total / n;
        const heading = s => {
            if (s <= spiral) return k * s * s / (2 * spiral);
            if (s <= spiral + hold) return k * spiral * 0.5 + k * (s - spiral);
            const u = s - spiral - hold;
            return k * spiral * 0.5 + k * hold + k * (u - u * u / (2 * spiral));
        };
        const curv = s => s <= spiral ? k * s / spiral : (s <= spiral + hold ? k : k * (1 - (s - spiral - hold) / spiral));
        const pts = [{ x: 0, y: 0, k: 0 }];
        let x = 0, y = 0;
        for (let i = 0; i < n; i++) {
            const mid = heading((i + 0.5) * ds);
            x += Math.cos(mid) * ds; y += Math.sin(mid) * ds;
            pts.push({ x: x, y: y, k: curv((i + 1) * ds) });
        }
        const t = y / Math.sin(theta);
        return { pts: pts, setback: x - t * Math.cos(theta), length: total };
    }
    AD.layoutPath = function (path, spacing, slacksOnly) {
        const cacheKey = spacing || 4;
        if (!slacksOnly && path._cache && path._cache[cacheKey]) return path._cache[cacheKey];
        const V = path.v, n = V.length, pieces = [];
        const corners = V.map((cur, i) => {
            const prev = V[(i - 1 + n) % n], next = V[(i + 1) % n];
            const ax = cur[0] - prev[0], ay = cur[1] - prev[1], bx = next[0] - cur[0], by = next[1] - cur[1];
            const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
            const theta = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
            const shape = cornerLocal(Math.abs(theta), cur[2], spiralLength(cur[2], Math.abs(theta), path.spiral));
            return { cur: cur, h0: Math.atan2(ay, ax), sign: theta < 0 ? -1 : 1, shape: shape, dx: ax / la, dy: ay / la, lb: lb };
        });
        /* slack: the spare straight metres of every edge; negative means two corners overlap. */
        const slacks = corners.map((c, i) => c.lb - c.shape.setback - corners[(i + 1) % n].shape.setback);
        const slack = Math.min.apply(null, slacks);
        if (slacksOnly) return { slacks: slacks, slack: slack };
        const world = [];
        let total = 0;
        const add = (x, y, k) => {
            const last = world[world.length - 1];
            if (last) total += Math.hypot(x - last.x, y - last.y);
            world.push({ x: x, y: y, k: k, s: total });
        };
        const edgeBetween = b => {
            const A = world[world.length - 1], dx = b.x - A.x, dy = b.y - A.y, len = Math.hypot(dx, dy);
            const steps = Math.max(1, Math.floor(len / 2));
            for (let i = 1; i < steps; i++) add(A.x + dx * i / steps, A.y + dy * i / steps, 0);
        };
        const entry = corners.map(c => ({ x: c.cur[0] - c.dx * c.shape.setback, y: c.cur[1] - c.dy * c.shape.setback }));
        let closeFrom = 0, closeTo = 0;
        for (let i = 0; i < n; i++) {
            const c = corners[i], co = Math.cos(c.h0), si = Math.sin(c.h0);
            if (i > 0) edgeBetween(entry[i]);
            for (const p of c.shape.pts) {
                const ly = p.y * c.sign;
                add(entry[i].x + p.x * co - ly * si, entry[i].y + p.x * si + ly * co, p.k * c.sign);
            }
            if (i === n - 1) closeFrom = total;
        }
        edgeBetween(entry[0]);
        /* The closing straight starts at the exit of the last corner and ends at the entry of the first. */
        const wrapLength = total + Math.hypot(world[0].x - world[world.length - 1].x, world[0].y - world[world.length - 1].y);
        const startS = (closeFrom + wrapLength) * 0.5;
        const count = Math.max(8, Math.round(wrapLength / (spacing || 4))), step = wrapLength / count;
        const points = [], kappa = [];
        let seg = 0;
        for (let i = 0; i < count; i++) {
            const s = (startS + i * step) % wrapLength;
            if (i === 0 || s < world[seg].s) seg = 0;
            while (seg < world.length - 1 && world[seg + 1].s <= s) seg++;
            const a = world[seg], b = world[(seg + 1) % world.length];
            const span = (seg + 1 < world.length ? b.s : wrapLength) - a.s || 1, t = clamp((s - a.s) / span, 0, 1);
            points.push([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]);
            kappa.push(a.k + (b.k - a.k) * t);
        }
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of points) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
        const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
        for (const p of points) { p[0] -= cx; p[1] -= cy; }
        const out = { points: points, kappa: kappa, length: wrapLength, step: step, centre: [cx, cy], slack: slack, slacks: slacks };
        (path._cache || (path._cache = {}))[cacheKey] = out;
        return out;
    };

    function catmull(p0, p1, p2, p3, t) {
        const t2 = t * t, t3 = t2 * t;
        return 0.5 * ((2 * p1) + (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    }

    function cellKey(cx, cy) { return cx + ',' + cy; }

    function wrapDelta(ds, length) {
        let d = ds % length;
        if (d > length * 0.5) d -= length;
        if (d < -length * 0.5) d += length;
        return d;
    }

    /* Smooth C2 hill profile: raised-cosine bump with continuous elevation, slope,
       and vertical curvature (negative curveZ at the crest launches fast cars). */
    AD.evalHills = function (hills, length, s) {
        if (!hills || !hills.length || !(length > 0)) return { z: 0, slope: 0, curveZ: 0 };
        const ss = ((s % length) + length) % length;
        let z = 0, slope = 0, curveZ = 0;
        for (let i = 0; i < hills.length; i++) {
            const h = hills[i], span = h.length, H = h.height;
            const ds = wrapDelta(ss - h.center, length);
            if (Math.abs(ds) < span * 0.5) {
                const u = ds / span + 0.5;
                const sinPi = Math.sin(Math.PI * u);
                z += H * sinPi * sinPi;
                slope += (Math.PI * H / span) * Math.sin(2 * Math.PI * u);
                curveZ += (2 * Math.PI * Math.PI * H / (span * span)) * Math.cos(2 * Math.PI * u);
            }
        }
        return { z: z, slope: slope, curveZ: curveZ };
    };

    AD.roadProfileAt = function (track, s) {
        if (!track || !track.maxZ) return { z: 0, slope: 0, curveZ: 0 };
        return AD.evalHills(track.hills, track.length, s);
    };

    AD.roadHeight = function (track, x, y) {
        if (!track || !track.maxZ) return 0;
        const sm = AD.sampleTrack(track, x, y);
        return sm.z || 0;
    };

    function resolveHills(manifest, length, samples, curvature, trackSeed) {
        const list = [];
        const pushHill = (center, span, height) => {
            const c = ((center % length) + length) % length;
            if (c - span * 0.5 < 180 || c + span * 0.5 > length - 140) return false;
            for (let i = 0; i < list.length; i++) {
                if (Math.abs(wrapDelta(c - list[i].center, length)) < (span + list[i].length) * 0.5 + 24) return false;
            }
            const peakCurve = 2 * Math.PI * Math.PI * height / (span * span);
            list.push({
                center: c, length: span, height: height,
                s0: c - span * 0.5, s1: c + span * 0.5,
                steep: peakCurve > 0.0045
            });
            return true;
        };
        if (Array.isArray(manifest.hills) && manifest.hills.length) {
            for (let i = 0; i < manifest.hills.length; i++) {
                const h = manifest.hills[i];
                const center = h.center !== undefined ? h.center : (h.at || 0) * length;
                pushHill(center, h.length || 160, h.height || 10);
            }
            return list;
        }
        if (manifest.dailyHills) {
            const rng = AD.rng(AD.hashString(manifest.id + '/hills/' + trackSeed));
            const out = [];
            let from = -1;
            for (let i = 0; i <= samples.length; i++) {
                const sVal = i < samples.length ? samples[i].s : length;
                const ok = i < samples.length && curvature[i] < 0.01 && sVal >= 180 && sVal <= length - 140;
                if (ok && from < 0) from = i;
                if (!ok && from >= 0) {
                    const a = samples[from].s, b = samples[i - 1].s;
                    if (b - a >= 185) out.push({ from: a, to: b });
                    from = -1;
                }
            }
            for (let i = 0; i < out.length && list.length < 3; i++) {
                const w = out[i], avail = w.to - w.from;
                const steep = i !== 1;
                const span = clamp(steep ? 148 + rng() * 16 : Math.min(270, avail - 20), 140, avail - 10);
                const height = steep ? 9.5 + rng() * 1.4 : 11.5 + rng() * 2.5;
                const center = w.from + span * 0.5 + rng() * Math.max(0, avail - span);
                pushHill(center, span, height);
            }
        }
        return list;
    }

    AD.buildTrack = function (manifest, seed) {
        const laid = manifest.path ? AD.layoutPath(manifest.path, 4) : null;
        const points = laid ? laid.points : AD.trackPoints(manifest);
        const trackSeed = (seed === undefined ? manifest.seed : seed) >>> 0;
        const positions = [];
        /* An authored layout is already sampled every 4 m along its exact centreline. */
        if (laid) for (const p of points) positions.push(p);
        else for (let i = 0; i < points.length; i++) {
            const p0 = points[(i - 1 + points.length) % points.length];
            const p1 = points[i];
            const p2 = points[(i + 1) % points.length];
            const p3 = points[(i + 2) % points.length];
            const span = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
            const steps = clamp(Math.round(span / 4), 10, 90);
            for (let j = 0; j < steps; j++) {
                const t = j / steps;
                positions.push([
                    catmull(p0[0], p1[0], p2[0], p3[0], t),
                    catmull(p0[1], p1[1], p2[1], p3[1], t)
                ]);
            }
        }

        const samples = [];
        let length = 0;
        for (let i = 0; i < positions.length; i++) {
            const p = positions[i];
            const prev = positions[(i - 1 + positions.length) % positions.length];
            const next = positions[(i + 1) % positions.length];
            if (i > 0) length += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
            const tx = next[0] - prev[0], ty = next[1] - prev[1];
            const len = Math.hypot(tx, ty) || 1;
            samples.push({
                x: p[0], y: p[1], s: length,
                tx: tx / len, ty: ty / len,
                nx: -ty / len, ny: tx / len,
                halfWidth: manifest.width * 0.5
            });
        }
        length += Math.hypot(positions[0][0] - positions[positions.length - 1][0],
            positions[0][1] - positions[positions.length - 1][1]);

        /* Hairpins get a wider road: the width follows the tightness of the corner (R 110 m and
           wider keep the base width, R 28 m and tighter grow by a fifth), smoothed over about 50 m. */
        const widen = new Float32Array(samples.length).fill(1);
        if (laid) {
            const sharp = laid.kappa.map(k => clamp((Math.abs(k) - 1 / 110) / (1 / 28 - 1 / 110), 0, 1));
            for (let i = 0; i < samples.length; i++) {
                let sum = 0;
                for (let k = -6; k <= 6; k++) sum += sharp[(i + k + samples.length) % samples.length];
                widen[i] = 1 + 0.2 * sum / 13;
            }
        }
        const grid = new Map();
        for (let i = 0; i < samples.length; i++) {
            const s = samples[i];
            const key = cellKey(Math.floor(s.x / GRID), Math.floor(s.y / GRID));
            let list = grid.get(key);
            if (!list) { list = []; grid.set(key, list); }
            list.push(i);
            s.halfWidth = manifest.width * 0.5 * (1 + 0.06 * Math.sin(s.s * 0.0022 + trackSeed % 17)) * widen[i];
        }

        const gates = [];
        for (let i = 0; i < 12; i++) gates.push(length * i / 12);
        /* Six rows of three pickup locations across the corridor. */
        const pads = [];
        for (let row = 0; row < 6; row++) {
            const s = length * (row + 0.5) / 6;
            for (let lane = -1; lane <= 1; lane++) {
                pads.push({ s: s, offset: lane * manifest.width * 0.24, row: row });
            }
        }

        /* Curvature in rad/m per sample (a 100 m radius reads 0.01). A short
           moving average removes the spline's sample-to-sample jitter. */
        const raw = new Float32Array(samples.length);
        for (let i = 0; i < samples.length; i++) {
            const a = samples[(i - 1 + samples.length) % samples.length];
            const b = samples[(i + 1) % samples.length];
            const gap = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            raw[i] = Math.abs(a.tx * b.ty - a.ty * b.tx) / gap;
        }
        const curvature = new Float32Array(samples.length);
        for (let i = 0; i < samples.length; i++) {
            let sum = 0;
            for (let k = -4; k <= 4; k++) sum += raw[(i + k + samples.length) % samples.length];
            curvature[i] = sum / 9;
        }

        const hills = resolveHills(manifest, length, samples, curvature, trackSeed);
        let maxZ = 0;
        for (let i = 0; i < samples.length; i++) {
            const prof = AD.evalHills(hills, length, samples[i].s);
            samples[i].z = prof.z;
            samples[i].slope = prof.slope;
            samples[i].curveZ = prof.curveZ;
            if (prof.z > maxZ) maxZ = prof.z;
        }

        const track = {
            id: manifest.id, name: manifest.name, manifest: manifest,
            seed: trackSeed, samples: samples, grid: grid, length: length,
            gates: gates, pads: pads, width: manifest.width, curvature: curvature,
            hills: hills, maxZ: maxZ,
            biome: BIOMES[manifest.biome] || BIOMES.alpine,
            biomeId: manifest.biome, zones: manifest.zones || [],
            laps: manifest.laps, points: points,
            /* Three timing sectors per lap give the race a rhythm: green and
               purple splits are what the driver is really chasing. */
            sectors: [length / 3, (length * 2) / 3],
            driftZones: typeof AD.buildDriftZones === 'function' ? AD.buildDriftZones({
                samples: samples, length: length
            }) : [],
            bounds: (function () {
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                for (const p of positions) {
                    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
                    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
                }
                return { minX, minY, maxX, maxY };
            })()
        };
        track.puddles = drainage(track);
        return track;
    };

    /* Standing water occupies one wheel line. Other low spots only fill in rain. */
    function drainage(track) {
        const rng = AD.rng(AD.hashString(track.id + '/drainage/' + track.seed)), out = [];
        const wetZones = track.zones.filter(z => z.type === 'wet');
        const rainy = ['harbour', 'forest', 'metro'].includes(track.biomeId);
        function add(fraction, side, permanent) {
            let bestF = fraction, p = AD.pointAt(track, bestF * track.length);
            if (Math.abs(p.slope || 0) > 0.08) {
                for (const shift of [0.012, -0.012, 0.025, -0.025, 0.04, -0.04]) {
                    const f2 = ((fraction + shift) % 1 + 1) % 1;
                    const p2 = AD.pointAt(track, f2 * track.length);
                    if (Math.abs(p2.slope || 0) < Math.abs(p.slope || 0)) { p = p2; bestF = f2; }
                    if (Math.abs(p.slope || 0) <= 0.05) break;
                }
            }
            const s = bestF * track.length;
            const off = side * p.halfWidth * 0.45;
            out.push({ s, x: p.x + p.nx * off, y: p.y + p.ny * off, z: p.z || 0, slope: p.slope || 0, tx: p.tx, ty: p.ty,
                length: 8 + rng() * 3, width: Math.min(3.6, p.halfWidth * 0.32), permanent });
        }
        for (const zone of wetZones) for (const part of [0.24, 0.77]) {
            add(zone.from + (zone.to - zone.from) * part, zone.side || (part < 0.5 ? -1 : 1), true);
        }
        if (rainy) for (let i = 0; i < 4; i++) {
            const fraction = (i + 0.32 + rng() * 0.36) / 4;
            if (out.every(p => Math.abs(p.s - fraction * track.length) > 32)) add(fraction, i % 2 ? 1 : -1, false);
        }
        return out;
    }

    AD.puddleLevel = (p, wetness) => p.permanent ? 1 : clamp((wetness - 0.25) * 1.7, 0, 1);

    AD.drivingSurface = function (track, sample, v, conditions) {
        const surface = AD.surfaceAt(track, sample.s, sample.offset, sample);
        const wetness = conditions?.wetness || 0;
        let puddle = 0;
        for (const p of track.puddles || []) {
            if (Math.abs(sample.s - p.s) > p.length + 6) continue;
            const dx = v.x - p.x, dy = v.y - p.y;
            const along = (dx * p.tx + dy * p.ty) / p.length;
            const across = (dy * p.tx - dx * p.ty) / p.width;
            puddle = Math.max(puddle, (1 - along * along - across * across) * AD.puddleLevel(p, wetness));
        }
        surface.puddle = puddle;
        surface.water = Math.max(surface.type === 'wet' ? 0.8 : 0, wetness, puddle);
        surface.grip *= (conditions?.grip ?? 1) * (1 - 0.38 * puddle);
        if (surface.type === 'asphalt' && surface.water > 0.35) surface.type = 'wet';
        return surface;
    };

    AD.sampleTrack = function (track, x, y) {
        const cx = Math.floor(x / GRID), cy = Math.floor(y / GRID);
        let best = -1, bestD2 = Infinity;
        for (let ox = -1; ox <= 1; ox++) {
            for (let oy = -1; oy <= 1; oy++) {
                const list = track.grid.get(cellKey(cx + ox, cy + oy));
                if (!list) continue;
                for (let k = 0; k < list.length; k++) {
                    const i = list[k], s = track.samples[i];
                    const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
                    if (d2 < bestD2) { bestD2 = d2; best = i; }
                }
            }
        }
        if (best < 0) {
            for (let i = 0; i < track.samples.length; i += 3) {
                const s = track.samples[i];
                const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
                if (d2 < bestD2) { bestD2 = d2; best = i; }
            }
        }
        const s = track.samples[best] || track.samples[0];
        const dx = x - s.x, dy = y - s.y;
        const offset = dx * s.nx + dy * s.ny;
        const along = dx * s.tx + dy * s.ty;
        const prof = track.maxZ ? AD.roadProfileAt(track, (s.s || 0) + along) : null;
        return {
            index: best, s: s.s, offset: offset,
            nx: s.nx, ny: s.ny, tx: s.tx, ty: s.ty,
            halfWidth: s.halfWidth, x: s.x, y: s.y,
            z: prof ? prof.z : 0, slope: prof ? prof.slope : 0, curveZ: prof ? prof.curveZ : 0
        };
    };

    /* The distance to the closest point of the whole loop, measured at the road edge. sampleTrack
       finds the nearest sample in its own cell neighbourhood, and that is not the nearest one when
       the track passes twice: a placement that keeps its distance from the whole loop needs the
       true distance, or a crude tree would stand in the near field of the other stretch.
       With a limit the search stops as soon as a sample is closer than that: the caller only asks
       whether the distance is enough, and the early exit keeps the scatter cheap. */
    AD.roadClearance = function (track, x, y, limit) {
        let best = Infinity, hw = 0;
        for (const s of track.samples) {
            const d = Math.hypot(x - s.x, y - s.y);
            if (d < best) { best = d; hw = s.halfWidth; }
            if (limit !== undefined && best - hw < limit) return best - hw;
        }
        return best - hw;
    };

    AD.pointAt = function (track, s) {
        const target = ((s % track.length) + track.length) % track.length;
        let lo = 0, hi = track.samples.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (track.samples[mid].s < target) lo = mid + 1; else hi = mid;
        }
        const idx = Math.max(0, lo - 1);
        const a = track.samples[idx];
        const b = track.samples[(idx + 1) % track.samples.length];
        const span = (b.s || track.length) - a.s || 4;
        const t = clamp((target - a.s) / span, 0, 1);
        const prof = track.maxZ ? AD.roadProfileAt(track, target) : null;
        return {
            x: AD.lerp(a.x, b.x, t), y: AD.lerp(a.y, b.y, t),
            z: prof ? prof.z : 0, slope: prof ? prof.slope : 0, curveZ: prof ? prof.curveZ : 0,
            nx: a.nx, ny: a.ny, tx: a.tx, ty: a.ty,
            halfWidth: a.halfWidth
        };
    };

    AD.surfaceAt = function (track, s, offset, sample) {
        let type = track.biome.base;
        const fraction = ((s % track.length) + track.length) % track.length / track.length;
        for (const zone of track.zones) {
            if (fraction >= zone.from && fraction <= zone.to && (zone.side === 0 || Math.sign(offset) === zone.side)) {
                type = zone.type;
            }
        }
        if (sample && Math.abs(offset) > sample.halfWidth) type = track.biome.runoff;
        const surface = AD.SURFACES[type] || AD.SURFACES.asphalt;
        return { grip: surface.grip, roll: surface.roll, type: type };
    };

    /* Runs of the lap where the road is nearly straight (curvature < 0.01),
       at least minLength metres long, as [{from, to}] in arc length. Runs do
       not wrap across the start/finish seam. */
    AD.straightWindows = function (track, minLength) {
        const out = [];
        const samples = track.samples, curvature = track.curvature;
        let from = -1;
        for (let i = 0; i <= samples.length; i++) {
            const straight = i < samples.length && curvature[i] < 0.01;
            if (straight && from < 0) from = i;
            if (!straight && from >= 0) {
                const a = samples[from].s;
                const b = samples[i - 1].s;
                if (b - a >= minLength) out.push({ from: a, to: b });
                from = -1;
            }
        }
        return out;
    };

    /* Daily routes carry a generated name; the shell shows a locale key instead. */
    AD.trackName = function (track, t) {
        if (track && typeof track.id === 'string' && track.id.indexOf('daily-') === 0 && typeof t === 'function') {
            return t('aura_drift.daily_route');
        }
        return track ? track.name : '';
    };

    AD.chunkKey = (cx, cy) => cx + ',' + cy;

    /* Props are generated per chunk and only outside the drivable corridor. */
    AD.chunkProps = function (track, cx, cy) {
        const rng = AD.rng(AD.hashString(track.id + '/props/' + cx + '/' + cy + '/' + track.seed));
        const props = [];
        const originX = cx * AD.CHUNK_METRES, originY = cy * AD.CHUNK_METRES;
        const count = track.biomeId === 'salt' ? 5 : 22;
        for (let i = 0; i < count; i++) {
            const x = originX + rng() * AD.CHUNK_METRES;
            const y = originY + rng() * AD.CHUNK_METRES;
            const sample = AD.sampleTrack(track, x, y);
            if (Math.abs(sample.offset) < sample.halfWidth + 7) continue;
            props.push({ x, y, kind: track.biomeId, size: 0.7 + rng() * 0.9, angle: rng() * Math.PI * 2 });
        }
        return props;
    };

    const HILLY_BIOMES = { alpine: true, desert: true, forest: true, glacier: true, industry: true };
    /* What a layout offers a driver, read from its exact curvature: the share of the lap with a radius under
       120 m, the tightest radius, the longest dead straight (radius over 500 m, around the seam) and the smallest
       distance between two parts of the road that are more than minArc metres apart along the lap. */
    AD.layoutStats = function (laid, minArc) {
        const n = laid.kappa.length, sp = laid.length / n;
        let tight = 0, peak = 0, best = 0, run = 0;
        for (let i = 0; i < n; i++) {
            const a = Math.abs(laid.kappa[i]);
            if (a > 1 / 120) tight += sp;
            if (a > peak) peak = a;
        }
        for (let i = 0; i < n * 2; i++) {
            if (Math.abs(laid.kappa[i % n]) < 1 / 500) { run++; if (run > best) best = Math.min(run, n); } else run = 0;
        }
        let clear = Infinity;
        const gap = Math.ceil((minArc || 200) / sp), pts = laid.points;
        for (let i = 0; i < n; i += 2) {
            for (let j = i + gap; j < n; j += 2) {
                if (n - (j - i) < gap) break;
                const dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1], d2 = dx * dx + dy * dy;
                if (d2 < clear) clear = d2;
            }
        }
        return { length: laid.length, tightShare: tight / laid.length, minRadius: peak > 1e-6 ? 1 / peak : Infinity, straight: best * sp, clearance: Math.sqrt(clear) };
    };

    /* A daily circuit is a random star-shaped polygon of 8 to 12 corners with a radius for each corner, rounded
       like the authored ones. It is accepted only if it has real corners (a fifth of the lap under 120 m radius,
       a corner under 45 m), a straight for the start line, room between its stretches of road and a length that
       makes a lap of about a minute and a half. Rejected layouts are redrawn from the next attempt's own seed. */
    const DAILY_TIGHT = [26, 30, 38], DAILY_FLOWING = [62, 80, 100, 115, 115];
    function dailyLayout(rng, width) {
        const n = 8 + Math.floor(rng() * 5);
        const base = 590 + rng() * 230, squash = 0.6 + rng() * 0.4, spin = rng() * Math.PI * 2;
        const v = [];
        for (let i = 0; i < n; i++) {
            const a = spin + Math.PI * 2 * (i + (rng() - 0.5) * 0.55) / n;
            const r = base * (0.4 + rng() * 0.65);
            const pool = rng() < 0.22 ? DAILY_TIGHT : DAILY_FLOWING;
            v.push([Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r * squash), pool[Math.floor(rng() * pool.length)]]);
        }
        /* Rounded corners need room: tighten the radii until every edge holds both setbacks. */
        let laid = null;
        for (let pass = 0; pass < 40; pass++) {
            laid = AD.layoutPath({ v: v }, 4, true);
            let tight = false;
            laid.slacks.forEach((slack, i) => {
                if (slack >= 3) return;
                tight = true;
                for (const j of [i, (i + 1) % n]) v[j][2] = Math.max(24, Math.round(v[j][2] * 0.93));
            });
            if (!tight) break;
        }
        if (laid.slack < 3) return null;
        /* The longest free edge carries the start line: it becomes the last edge. */
        let best = 0;
        laid.slacks.forEach((slack, i) => { if (slack > laid.slacks[best]) best = i; });
        if (laid.slacks[best] < 230) return null;
        const rotated = v.slice(best + 1).concat(v.slice(0, best + 1));
        return { v: rotated };
    }
    AD.dailyTrack = function (seed) {
        const rng = AD.rng((seed >>> 0) || 1);
        const biomeIds = Object.keys(BIOMES);
        const biome = biomeIds[Math.floor(rng() * biomeIds.length)];
        const manifest = {
            id: 'daily-' + (seed >>> 0), name: 'Tagesroute', seed: seed >>> 0,
            width: 19 + Math.floor(rng() * 12), laps: 3, biome: biome, zones: [],
            dailyHills: !!HILLY_BIOMES[biome]
        };
        for (let attempt = 0; attempt < 80; attempt++) {
            const draw = AD.rng((((seed >>> 0) ^ Math.imul(attempt + 1, 0x9E3779B1)) >>> 0) || 1);
            const path = dailyLayout(draw, manifest.width);
            if (!path) continue;
            const laid = AD.layoutPath(path, 4), st = AD.layoutStats(laid, 200);
            if (st.length < 2500 || st.length > 4200 || st.tightShare < 0.2 || st.minRadius > 45 ||
                st.straight < 250 || st.clearance < manifest.width * 2.6) continue;
            manifest.path = path;
            const track = AD.buildTrack(manifest, manifest.seed);
            if (!AD.validateTrack(track).ok || !AD.straightWindows(track, 330).length) { delete manifest.path; continue; }
            return manifest;
        }
        /* No draw passed (never seen in practice): fall back on one of the authored circuits. */
        const source = AD.TRACKS[(seed >>> 0) % AD.TRACKS.length];
        manifest.path = { v: source.path.v.map(p => p.slice()) };
        manifest.width = source.width;
        return manifest;
    };

    AD.validateTrack = function (track) {
        const reasons = [];
        if (!track || !track.samples || track.samples.length < 200) reasons.push('too few samples');
        if (track.length < 1500) reasons.push('track too short');
        if (track.width < 12) reasons.push('track too narrow');
        let minRadius = Infinity, maxGap = 0, badElevation = false;
        for (let i = 0; i < track.samples.length; i++) {
            const a = track.samples[i], b = track.samples[(i + 1) % track.samples.length];
            const gap = Math.hypot(b.x - a.x, b.y - a.y);
            maxGap = Math.max(maxGap, gap);
            const cross = a.tx * b.ty - a.ty * b.tx;
            if (Math.abs(cross) > 1e-6) minRadius = Math.min(minRadius, gap / Math.abs(cross));
            const az = a.z || 0, asl = a.slope || 0, acz = a.curveZ || 0;
            if (!Number.isFinite(az) || !Number.isFinite(asl) || !Number.isFinite(acz) || az < -1e-6 || Math.abs(asl) > 0.35) {
                badElevation = true;
            }
        }
        if (badElevation || Math.abs((track.samples[0] && track.samples[0].z) || 0) >= 1e-3) {
            reasons.push('invalid elevation profile');
        }
        if (maxGap > 8) reasons.push('spline spacing too large');
        if (minRadius < 14) reasons.push('corner radius too tight: ' + AD.round2(minRadius));
        /* Only compare sections that are far apart along the loop. Samples near
           the start/finish seam are neighbours, not a self-intersection. */
        for (let i = 0; i < track.samples.length; i += 6) {
            const a = track.samples[i];
            for (let j = i + 60; j < track.samples.length; j += 6) {
                const along = Math.min(j - i, track.samples.length - (j - i));
                if (along < 60) continue;
                const b = track.samples[j];
                if (Math.abs(b.x - a.x) > track.width * 1.6 || Math.abs(b.y - a.y) > track.width * 1.6) continue;
                if (Math.hypot(b.x - a.x, b.y - a.y) < track.width * 0.85) {
                    reasons.push('overlapping road sections');
                    i = track.samples.length;
                    break;
                }
            }
        }
        return { ok: reasons.length === 0, reasons: reasons, minRadius: minRadius, maxGap: maxGap, length: track.length };
    };
})();
