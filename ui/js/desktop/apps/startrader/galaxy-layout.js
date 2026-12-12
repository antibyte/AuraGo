/* StarTrader galaxy-layout: system positions per shape, gate systems, stars, bodies, belts and dock sites. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TWO_PI = Math.PI * 2;
    const CX = 500;
    const CY = 500;
    const DMIN = { spiral2: 40, spiral4: 40, barred: 40, elliptical: 40, ring: 36, irregular: 40, cluster: 30 };

    const STAR_LIST = ['M', 'K', 'G', 'F', 'A', 'B', 'O', 'wd', 'ns', 'binary'];
    const STAR_WEIGHT = { M: 30, K: 20, G: 14, F: 10, A: 6, B: 3, O: 1, wd: 5, ns: 2, binary: 9 };
    const BINARY_CLASSES = ['F', 'G', 'K', 'M'];
    const BINARY_WEIGHT = { F: 2, G: 3, K: 4, M: 5 };
    const STAR_TABLE = {
        O: { color: '#9db4ff', radius: 1500, H: 12000 },
        B: { color: '#aabfff', radius: 1300, H: 10000 },
        A: { color: '#cad7ff', radius: 1100, H: 8000 },
        F: { color: '#f8f7ff', radius: 1000, H: 6500 },
        G: { color: '#fff4ea', radius: 900, H: 5500 },
        K: { color: '#ffd2a1', radius: 800, H: 4500 },
        M: { color: '#ffb36b', radius: 650, H: 3500 },
        wd: { color: '#e6f0ff', radius: 250, H: 3200 },
        ns: { color: '#c8e8ff', radius: 120, H: 3000 }
    };
    const STAR_BODY_MOD = { O: -1, B: -1, wd: -2, ns: -2, M: -0.5, G: 0.5, K: 0.5 };

    const KIND_INNER = { lava: 35, barren: 30, toxic: 20, desert: 15 };
    const KIND_HAB = { terran: 22, ocean: 16, jungle: 14, desert: 14, tundra: 10, gasgiant: 10, barren: 8, toxic: 6 };
    const KIND_OUTER = { gasgiant: 40, ice: 30, barren: 15, tundra: 10, toxic: 5 };
    const MOON_KIND = { barren: 40, ice: 30, toxic: 15, terran: 10, lava: 5 };
    const RING_CHANCE = { gasgiant: 0.45, ice: 0.10 };
    const SITE_WEIGHT = { terran: 10, ocean: 7, jungle: 6, desert: 5, tundra: 4, ice: 3, barren: 2, toxic: 1.5, lava: 1 };
    const DOCK_COUNT = [1, 2, 3, 4];
    const DOCK_COUNT_WEIGHT = [20, 35, 30, 15];
    const MAX_BODIES = 9;

    const gateCache = new Map();
    function galStream() {
        return ST.galaxyAttrs.stream.apply(null, arguments);
    }

    function round1(v) {
        return Math.round(v * 10) / 10;
    }

    function round(v, k) {
        const f = Math.pow(10, k);
        return Math.round(v * f) / f;
    }

    // These private distributions never change. Preserve insertion order, one
    // draw per body and the strict comparison used by rng.weighted.
    const COLD_MOON = { ...MOON_KIND, barren: MOON_KIND.barren + MOON_KIND.terran, terran: 0 };
    const bands = new Map();

    function pickFromTable(rng, table) {
        let band = bands.get(table);
        if (!band) {
            const keys = Object.keys(table).filter(k => table[k] > 0);
            let sum = 0;
            const ends = keys.map(k => (sum += table[k]));
            band = { keys, ends, sum };
            bands.set(table, band);
        }
        const x = rng.next() * band.sum;
        let i = 0;
        while (i + 1 < band.ends.length && x >= band.ends[i]) i++;
        return band.keys[i];
    }

    // ---- shapes (rule 3) ----------------------------------------------------------------------

    function discPoint(rng, radius) {
        const r = radius * Math.sqrt(rng.next());
        const th = rng.next() * TWO_PI;
        return [r * Math.cos(th), r * Math.sin(th)];
    }

    function rotate(x, y, a) {
        const c = Math.cos(a);
        const s = Math.sin(a);
        return [x * c - y * s, x * s + y * c];
    }

    function spiralShape(k) {
        return function (rng, phi0) {
            return function () {
                if (rng.chance(0.15)) {
                    const r0 = Math.abs(rng.gauss()) * 70;
                    const t0 = rng.next() * TWO_PI;
                    return [r0 * Math.cos(t0), r0 * Math.sin(t0)];
                }
                const arm = rng.int(k);
                const u = Math.pow(rng.next(), 0.7);
                const r = 40 + 400 * u;
                const th = phi0 + arm * TWO_PI / k + u * 3 * Math.PI;
                const sg = 18 + 30 * u;
                const gx = rng.gauss() * sg;
                const gy = rng.gauss() * sg;
                return [r * Math.cos(th) + gx, r * Math.sin(th) + gy];
            };
        };
    }

    function barredShape(rng, phi0) {
        return function () {
            const u = rng.next();
            if (u < 0.30) {
                const x = rng.range(-220, 220);
                const y = rng.gauss() * 25;
                return rotate(x, y, phi0);
            }
            if (u < 0.85) {
                const arm = rng.int(2);
                const r = rng.range(220, 440);
                const th = phi0 + arm * Math.PI + (r - 220) / 220 * 1.6 * Math.PI;
                const gx = rng.gauss() * 28;
                const gy = rng.gauss() * 28;
                return [r * Math.cos(th) + gx, r * Math.sin(th) + gy];
            }
            const bx = rng.gauss() * 60;
            const by = rng.gauss() * 60;
            return [bx, by];
        };
    }

    function ellipticalShape(rng, phi0) {
        return function () {
            const x = rng.gauss() * 190;
            const y = rng.gauss() * 120;
            const p = rotate(x, y, phi0);
            return Math.sqrt(p[0] * p[0] + p[1] * p[1]) > 460 ? null : p;
        };
    }

    function ringShape(rng) {
        return function () {
            const r = rng.chance(0.8) ? 330 + rng.gauss() * 35 : Math.abs(rng.gauss()) * 60;
            const th = rng.next() * TWO_PI;
            return [r * Math.cos(th), r * Math.sin(th)];
        };
    }

    function irregularShape(rng) {
        const blobs = [];
        const count = rng.irange(3, 5);
        for (let i = 0; i < count; i++) {
            const c = discPoint(rng, 300);
            blobs.push({ x: c[0], y: c[1], sg: rng.range(60, 140), w: rng.range(0.5, 1.5) });
        }
        return function () {
            const b = rng.weighted(blobs, function (o) { return o.w; });
            const gx = rng.gauss() * b.sg;
            const gy = rng.gauss() * b.sg;
            return [b.x + gx, b.y + gy];
        };
    }

    function clusterShape(rng) {
        const want = rng.irange(6, 9);
        const centres = [];
        for (let tries = 0; tries < 200 && centres.length < want; tries++) {
            const c = discPoint(rng, 380);
            let ok = true;
            for (let i = 0; i < centres.length && ok; i++) {
                const dx = centres[i][0] - c[0];
                const dy = centres[i][1] - c[1];
                if (Math.sqrt(dx * dx + dy * dy) < 180) ok = false;
            }
            if (ok) centres.push(c);
        }
        return function () {
            if (rng.chance(0.10)) return discPoint(rng, 450);
            const c = rng.pick(centres);
            const gx = rng.gauss() * 45;
            const gy = rng.gauss() * 45;
            return [c[0] + gx, c[1] + gy];
        };
    }

    const SHAPE_MAKERS = {
        spiral2: spiralShape(2), spiral4: spiralShape(4), barred: barredShape, elliptical: ellipticalShape,
        ring: ringShape, irregular: irregularShape, cluster: clusterShape
    };

    function makeGrid(pts, dmin) {
        const cells = new Map();
        for (let i = 0; i < pts.length; i++) addToGrid(cells, dmin, pts[i], i);
        return cells;
    }

    function cellKey(ix, iy) {
        return ix * 4096 + iy;
    }

    function addToGrid(cells, dmin, p, i) {
        const key = cellKey(Math.floor(p[0] / dmin), Math.floor(p[1] / dmin));
        const list = cells.get(key);
        if (list) list.push(i);
        else cells.set(key, [i]);
    }

    function isFree(cells, pts, dmin, x, y) {
        const ix = Math.floor(x / dmin);
        const iy = Math.floor(y / dmin);
        const lim = dmin * dmin;
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const list = cells.get(cellKey(ix + dx, iy + dy));
                if (!list) continue;
                for (let k = 0; k < list.length; k++) {
                    const p = pts[list[k]];
                    const ex = p[0] - x;
                    const ey = p[1] - y;
                    if (ex * ex + ey * ey < lim) return false;
                }
            }
        }
        return true;
    }

    function points(seed, g, shape, n) {
        const rng = galStream(seed, g, 'layout');
        const phi0 = rng.next() * TWO_PI;
        const maker = SHAPE_MAKERS[shape] || SHAPE_MAKERS.irregular;
        const draw = maker(rng, phi0);
        let dmin = DMIN[shape] || 40;
        const pts = [];
        let cells = makeGrid(pts, dmin);
        let sinceRelax = 0;
        let total = 0;
        const hardCap = 60 * n * 24;
        while (pts.length < n) {
            sinceRelax++;
            total++;
            const c = total > hardCap ? [rng.range(30, 970) - CX, rng.range(30, 970) - CY] : draw();
            if (c) {
                const x = round1(CX + c[0]);
                const y = round1(CY + c[1]);
                if (x >= 30 && x <= 970 && y >= 30 && y <= 970 && isFree(cells, pts, dmin, x, y)) {
                    pts.push([x, y]);
                    addToGrid(cells, dmin, [x, y], pts.length - 1);
                }
            }
            if (pts.length < n && sinceRelax >= 60 * n) {
                sinceRelax = 0;
                dmin = Math.max(22, dmin * 0.9);
                cells = makeGrid(pts, dmin);
            }
        }
        return pts;
    }

    // ---- gate systems (rule 4) ----------------------------------------------------------------

    function gateMap(seed, g) {
        const key = seed + '|' + g;
        const hit = gateCache.get(key);
        if (hit) return hit;
        const lay = ST.galaxy.layout(seed, g);
        const stub = ST.galaxy.stub(seed, g);
        const pts = lay.pts;
        const rs = [];
        const ang = [];
        let far = 0;
        for (let s = 0; s < pts.length; s++) {
            const dx = pts[s][0] - CX;
            const dy = pts[s][1] - CY;
            rs.push(Math.sqrt(dx * dx + dy * dy));
            ang.push(Math.atan2(dy, dx));
            if (rs[s] >= 220) far++;
        }
        const used = new Set();
        const map = {};
        for (let i = 0; i < stub.links.length; i++) {
            const h = stub.links[i];
            const other = ST.galaxy.stub(seed, h);
            const theta = Math.atan2(other.my - stub.my, other.mx - stub.mx);
            let best = -1;
            let bestScore = -Infinity;
            for (let pass = 0; pass < 2 && best < 0; pass++) {
                for (let s = 0; s < pts.length; s++) {
                    if (used.has(s)) continue;
                    if (pass === 0 && far > 0 && rs[s] < 220) continue;
                    const score = Math.cos(ang[s] - theta) * rs[s] / 500;
                    if (score > bestScore) {
                        bestScore = score;
                        best = s;
                    }
                }
            }
            used.add(best);
            map[h] = { s: best, angle: theta };
        }
        gateCache.set(key, map);
        if (gateCache.size > 24) gateCache.delete(gateCache.keys().next().value);
        return map;
    }

    function gateSystem(seed, g, h) {
        const hit = gateMap(seed, g)[h];
        return hit ? hit.s : -1;
    }

    function gateAngle(seed, g, h) {
        const hit = gateMap(seed, g)[h];
        return hit ? hit.angle : 0;
    }

    // ---- stars (rule 5) -----------------------------------------------------------------------

    function star(seed, g, s) {
        const rng = galStream(seed, g, 'star', s);
        let cls = rng.weighted(STAR_LIST, function (k) { return STAR_WEIGHT[k]; });
        let binary = false;
        if (cls === 'binary') {
            binary = true;
            cls = rng.weighted(BINARY_CLASSES, function (k) { return BINARY_WEIGHT[k]; });
        }
        const t = STAR_TABLE[cls];
        return { star: { cls: cls, color: t.color, radius: t.radius, binary: binary }, H: t.H };
    }

    // ---- natural bodies (rule 6) --------------------------------------------------------------

    function makeBody(base, i, name, kind, orbit, angle, radius, parent, rings) {
        return {
            id: base.id + '-b' + i, i: i, name: name, kind: kind, orbit: round1(orbit), angle: round(angle, 4),
            radius: round1(radius), seed: ST.rng.mix(base.seed, i), parent: parent, rings: rings, dock: null
        };
    }

    // seedOf(seed, 'body', g, s, i) = mix(seedOf(seed, 'body', g, s), i): the per-system part is hashed once.
    let bodyPrefix;
    function bodyBase(seed, g, s) {
        if (!bodyPrefix || bodyPrefix.seed !== seed || bodyPrefix.g !== g) {
            bodyPrefix = { seed, g, state: ST.rng.seedOf(seed, 'body', g) };
        }
        return { id: 'g' + g + '-s' + s, seed: ST.rng.mix(bodyPrefix.state, s) };
    }

    function zoneTable(star, H, orbit) {
        if (star.cls === 'wd' || star.cls === 'ns') return KIND_INNER;
        if (orbit < 0.75 * H) return KIND_INNER;
        return orbit <= 1.5 * H ? KIND_HAB : KIND_OUTER;
    }

    function radiusFor(rng, kind) {
        if (kind === 'gasgiant') return rng.range(700, 900);
        if (kind === 'lava' || kind === 'barren' || kind === 'ice') return rng.range(300, 520);
        return rng.range(420, 650);
    }

    function ringsFor(rng, kind, radius, palette) {
        const p = RING_CHANCE[kind] === undefined ? 0.03 : RING_CHANCE[kind];
        if (!rng.chance(p)) return null;
        return {
            r0: round1(1.4 * radius), r1: round1(radius * rng.range(1.9, 2.4)),
            color: ST.util.mixHex(palette.c, '#b8a890', 0.6)
        };
    }

    function moonKind(rng, parentOrbit, star, H) {
        // A fresh table per moon would grow the cache on every visit.
        const habitable = zoneTable(star, H, parentOrbit) === KIND_HAB;
        return pickFromTable(rng, habitable ? MOON_KIND : COLD_MOON);
    }

    function bodies(seed, g, s, starInfo, H, systemName, palette) {
        const rng = galStream(seed, g, 'bodies', s);
        const base = bodyBase(seed, g, s);
        const mod = STAR_BODY_MOD[starInfo.cls] || 0;
        const n = ST.util.clamp(Math.round(5 + rng.gauss() * 1.6 + mod), 2, MAX_BODIES);
        const out = [];
        for (let i = 0; i < n; i++) {
            const orbit = 3000 + 13000 * (i + rng.range(0.15, 0.85)) / n;
            const angle = rng.next() * TWO_PI;
            const kind = pickFromTable(rng, zoneTable(starInfo, H, orbit));
            const radius = radiusFor(rng, kind);
            const rings = ringsFor(rng, kind, radius, palette);
            const name = ST.names.body(rng, systemName, i);
            out.push(makeBody(base, i, name, kind, orbit, angle, radius, -1, rings));
        }
        const primaries = out.length;
        for (let p = 0; p < primaries && out.length < MAX_BODIES; p++) {
            const parent = out[p];
            if (parent.kind !== 'gasgiant' || !rng.chance(0.35)) continue;
            const i = out.length;
            const kind = moonKind(rng, parent.orbit, starInfo, H);
            const radius = rng.range(300, 420);
            const name = ST.names.body(rng, systemName, i);
            out.push(makeBody(base, i, name, kind, parent.orbit, parent.angle + 2600 / parent.orbit, radius, p, null));
        }
        return out;
    }

    // ---- belt (rule 7) ------------------------------------------------------------------------

    function belt(seed, g, s, list) {
        const rng = galStream(seed, g, 'belt', s);
        if (!rng.chance(0.4)) return null;
        const orbits = [3000, 18000];
        let maxOrbit = 3000;
        for (let i = 0; i < list.length; i++) {
            orbits.push(list[i].orbit);
            if (list[i].orbit > maxOrbit) maxOrbit = list[i].orbit;
        }
        orbits.sort(function (a, b) { return a - b; });
        let gap = 0;
        let lo = 3000;
        for (let i = 1; i < orbits.length; i++) {
            if (orbits[i] - orbits[i - 1] > gap) {
                gap = orbits[i] - orbits[i - 1];
                lo = orbits[i - 1];
            }
        }
        let c;
        let w;
        if (gap >= 1200) {
            c = lo + gap / 2;
            w = Math.min(1800, gap / 2);
        } else {
            c = Math.min(18000, maxOrbit + 1600);
            w = 1200;
        }
        return { r0: round1(c - w / 2), r1: round1(c + w / 2) };
    }

    // ---- dock sites (rule 8) ------------------------------------------------------------------

    function candidateSites(system) {
        const sites = [];
        for (let i = 0; i < system.bodies.length; i++) {
            const b = system.bodies[i];
            if (b.kind === 'gasgiant') sites.push({ t: 'gg', parent: b.i, w: 4 });
            else sites.push({ t: 'body', i: b.i, w: SITE_WEIGHT[b.kind] || 1 });
        }
        if (system.belt) sites.push({ t: 'ast', w: 3 });
        sites.push({ t: 'free', w: 2 });
        return sites;
    }

    function addStation(seed, g, s, system, rng, site) {
        const i = system.bodies.length;
        let kind = 'station';
        let orbit;
        let angle;
        let radius = 90;
        let parent = -1;
        if (site.t === 'gg') {
            const gg = system.bodies[site.parent];
            orbit = gg.orbit;
            angle = gg.angle - 2200 / gg.orbit;
            parent = gg.i;
        } else if (site.t === 'free') {
            orbit = rng.range(3500, 15000);
            angle = rng.next() * TWO_PI;
        } else {
            kind = 'asteroid';
            orbit = (system.belt.r0 + system.belt.r1) / 2;
            angle = rng.next() * TWO_PI;
            radius = 140;
        }
        const name = ST.names.station(rng, system.name);
        system.bodies.push(makeBody(bodyBase(seed, g, s), i, name, kind, orbit, angle, radius, parent, null));
        return i;
    }

    function docks(seed, g, s, system) {
        const rng = galStream(seed, g, 'docks', s);
        let k = rng.weighted(DOCK_COUNT, function (v, i) { return DOCK_COUNT_WEIGHT[i]; });
        if (system.gate) k = Math.max(k, 2);
        let pool = candidateSites(system);
        const take = Math.min(k, pool.length);
        const out = [];
        for (let n = 0; n < take; n++) {
            const site = rng.weighted(pool, function (o) { return o.w; });
            pool = pool.filter(function (o) { return o !== site; });
            out.push(site.t === 'body' ? site.i : addStation(seed, g, s, system, rng, site));
        }
        return out;
    }

    ST.galaxyLayout = {
        DMIN: DMIN,
        STAR_TABLE: STAR_TABLE,
        STAR_WEIGHT: STAR_WEIGHT,
        SITE_WEIGHT: SITE_WEIGHT,
        points: points,
        gateSystem: gateSystem,
        gateAngle: gateAngle,
        star: star,
        bodies: bodies,
        belt: belt,
        docks: docks,
        clearCache: function () { gateCache.clear(); bodyPrefix = null; }
    };
})(typeof window !== 'undefined' ? window : globalThis);
