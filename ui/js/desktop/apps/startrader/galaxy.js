/* StarTrader galaxy: the 64-galaxy universe, gate graph, galaxy generation stages, lookups and start docks. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    if (!ST.goods || !Array.isArray(ST.goods.ECONOMIES) || ST.goods.ECONOMIES.length !== 11 ||
        !ST.goods.ECONOMIES.every(function (id) { return typeof id === 'string'; })) {
        throw new Error('startrader: ST.goods.ECONOMIES missing');
    }

    const START_G = 27;
    const SHAPES = ['spiral2', 'spiral4', 'barred', 'elliptical', 'ring', 'irregular', 'cluster'];
    const SHAPE_WEIGHT = [18, 14, 14, 16, 10, 14, 14];
    const STAR_CLASSES = ['O', 'B', 'A', 'F', 'G', 'K', 'M', 'wd', 'ns'];
    const BODY_KINDS = ['terran', 'ocean', 'desert', 'jungle', 'ice', 'tundra', 'lava', 'barren', 'toxic', 'gasgiant',
        'city', 'station', 'asteroid'];
    const GOVERNMENTS = ['democracy', 'corporate', 'monarchy', 'theocracy', 'military', 'commune', 'anarchy', 'pirate'];
    const COUNT = 64;
    const GALAXY_CACHE = 3;
    const LAYOUT_CACHE = 8;
    const UNIVERSE_CACHE = 2;

    const universes = new Map();
    const layouts = new Map();
    const galaxies = new Map();

    function hsl(h, s, l) {
        const hh = ((h % 360) + 360) % 360;
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const hp = hh / 60;
        const x = c * (1 - Math.abs(hp % 2 - 1));
        const k = Math.min(5, Math.floor(hp)), m = l - c / 2;
        const r = k === 0 || k === 5 ? c : k === 1 || k === 4 ? x : 0, g = k === 1 || k === 2 ? c : k === 0 || k === 3 ? x : 0;
        return ST.util.hex((r + m) * 255, (g + m) * 255, ((k === 3 || k === 4 ? c : k === 2 || k === 5 ? x : 0) + m) * 255);
    }

    function lru(map, key, value, max) {
        map.delete(key);
        map.set(key, value);
        while (map.size > max) map.delete(map.keys().next().value);
        return value;
    }

    function touch(map, key) {
        const hit = map.get(key);
        if (hit === undefined) return undefined;
        map.delete(key);
        map.set(key, hit);
        return hit;
    }

    // ---- gate graph (rule 2) ------------------------------------------------------------------

    function kingEdges() {
        const out = [];
        for (let g = 0; g < COUNT; g++) {
            const row = Math.floor(g / 8);
            const col = g % 8;
            if (col < 7) out.push({ a: g, b: g + 1, orth: true });
            if (row < 7) out.push({ a: g, b: g + 8, orth: true });
            if (col < 7 && row < 7) out.push({ a: g, b: g + 9, orth: false });
            if (col > 0 && row < 7) out.push({ a: g, b: g + 7, orth: false });
        }
        return out;
    }

    function crossingDiagonal(e) {
        return e.b - e.a === 9 ? [e.a + 1, e.a + 8] : [e.a - 1, e.b + 1];
    }

    function buildLinks(seed) {
        const edges = kingEdges();
        edges.forEach(function (e) {
            e.w = ST.rng.seedOf(seed, 'link', Math.min(e.a, e.b), Math.max(e.a, e.b)) / 4294967296;
        });
        const byWeight = function (p, q) { return p.w - q.w || p.a - q.a || p.b - q.b; };
        const links = [];
        const deg = new Array(COUNT).fill(0);
        for (let g = 0; g < COUNT; g++) links.push(new Set());
        const add = function (a, b) {
            links[a].add(b);
            links[b].add(a);
            deg[a] += 1;
            deg[b] += 1;
        };
        const orth = edges.filter(function (e) { return e.orth; }).sort(byWeight);
        const parent = [];
        for (let g = 0; g < COUNT; g++) parent.push(g);
        const find = function (x) {
            while (parent[x] !== x) {
                parent[x] = parent[parent[x]];
                x = parent[x];
            }
            return x;
        };
        orth.forEach(function (e) {
            const ra = find(e.a);
            const rb = find(e.b);
            if (ra !== rb) {
                parent[ra] = rb;
                add(e.a, e.b);
            }
        });
        const sortedKing = edges.slice().sort(byWeight);
        for (let g = 0; g < COUNT; g++) {
            if (deg[g] >= 2) continue;
            const pick = sortedKing.find(function (e) {
                if (e.a !== g && e.b !== g) return false;
                const o = e.a === g ? e.b : e.a;
                if (links[g].has(o) || deg[o] > 3) return false;
                if (e.orth) return true;
                const x = crossingDiagonal(e);
                return !links[x[0]].has(x[1]);
            });
            if (pick) {
                add(g, pick.a === g ? pick.b : pick.a);
                continue;
            }
            let best = -1;
            let bestD = Infinity;
            for (let o = 0; o < COUNT; o++) {
                if (o === g || links[g].has(o) || deg[o] > 3) continue;
                const d = Math.max(Math.abs(Math.floor(o / 8) - Math.floor(g / 8)), Math.abs(o % 8 - g % 8));
                if (d < bestD) {
                    bestD = d;
                    best = o;
                }
            }
            if (best >= 0) add(g, best);
        }
        const extra = ST.rng.stream(seed, 'uni', 'extra');
        orth.forEach(function (e) {
            const u = extra.next();
            if (u < 0.15 && !links[e.a].has(e.b) && deg[e.a] <= 3 && deg[e.b] <= 3) add(e.a, e.b);
        });
        return links.map(function (set) { return Array.from(set).sort(function (p, q) { return p - q; }); });
    }

    // ---- universe (rule 1) --------------------------------------------------------------------

    function buildStub(seed, g) {
        const rng = ST.rng.stream(seed, 'uni', g);
        const row = Math.floor(g / 8);
        const col = g % 8;
        const mx = Math.round((col + 0.5 + rng.range(-0.28, 0.28)) * 125 * 10) / 10;
        const my = Math.round((row + 0.5 + rng.range(-0.28, 0.28)) * 125 * 10) / 10;
        const name = ST.names.galaxy(rng);
        const shape = rng.weighted(SHAPES, function (v, i) { return SHAPE_WEIGHT[i]; });
        const size = rng.irange(60, 110);
        let techBias = Math.round(ST.util.clamp(rng.gauss() * 0.75, -1.5, 1.5) * 10) / 10;
        let dangerBias = Math.round(100 * (0.05 + 0.9 * Math.pow(rng.next(), 1.2))) / 100;
        const h0 = rng.next() * 360;
        const palette = {
            a: hsl(h0, 0.70, 0.55), b: hsl(h0 + rng.pick([30, 150, 180, 210]), 0.65, 0.50),
            c: hsl(h0 + 60, 0.50, 0.70), sky: hsl(h0, 0.45, 0.07)
        };
        if (g === START_G) {
            techBias = Math.max(techBias, 0.3);
            dangerBias = Math.min(dangerBias, 0.35);
        }
        return { g: g, name: name, shape: shape, mx: mx, my: my, size: size, palette: palette, techBias: techBias, dangerBias: dangerBias, links: [] };
    }

    function universe(seed) {
        const key = String(seed);
        const hit = touch(universes, key);
        if (hit) return hit;
        const list = [], base = ST.rng.hash32(key); // seedOf(base, ...) equals seedOf(key, ...)
        for (let g = 0; g < COUNT; g++) list.push(buildStub(base, g));
        const links = buildLinks(base);
        list.forEach(function (st, g) { st.links = links[g]; });
        const hash = base.toString(16);
        return lru(universes, key, { seed: key, key: ('0000000' + hash).slice(-8), galaxies: list }, UNIVERSE_CACHE);
    }

    function validG(g) {
        return Number.isInteger(g) && g >= 0 && g < COUNT;
    }

    function stub(seed, g) {
        return validG(g) ? universe(seed).galaxies[g] : null;
    }

    function layout(seed, g) {
        const st = stub(seed, g);
        if (!st) return null;
        const key = String(seed) + '|' + g;
        const hit = touch(layouts, key);
        if (hit) return hit;
        const lay = { g: g, shape: st.shape, n: st.size, pts: ST.galaxyLayout.points(String(seed), g, st.shape, st.size) };
        return lru(layouts, key, lay, LAYOUT_CACHE);
    }

    // ---- galaxy generation (rule 9) -----------------------------------------------------------

    function systemName(used, rng) {
        let name = '';
        for (let t = 0; t < 5; t++) {
            name = ST.names.system(rng);
            if (!used.has(name.toLowerCase())) break;
        }
        const base = name;
        for (let k = 2; used.has(name.toLowerCase()); k++) name = base + ' ' + ST.names.roman(k);
        used.add(name.toLowerCase());
        return name;
    }

    function buildSystems(seed, g, st, lay, gateSet) {
        const used = new Set();
        const systems = [];
        const sites = [];
        for (let s = 0; s < lay.n; s++) {
            const name = systemName(used, ST.galaxyAttrs.stream(seed, g, 'sysname', s));
            const info = ST.galaxyLayout.star(seed, g, s);
            const sys = {
                id: 'g' + g + '-s' + s, g: g, s: s, name: name, x: lay.pts[s][0], y: lay.pts[s][1], star: info.star,
                bodies: [], belt: null, security0: 0, traffic0: 0, gate: gateSet.has(s)
            };
            sys.bodies = ST.galaxyLayout.bodies(seed, g, s, info.star, info.H, name, st.palette);
            sys.belt = ST.galaxyLayout.belt(seed, g, s, sys.bodies);
            sites.push(ST.galaxyLayout.docks(seed, g, s, sys));
            systems.push(sys);
        }
        return { systems: systems, sites: sites };
    }

    function buildGates(seed, g, st) {
        return st.links.map(function (h) {
            return {
                s: ST.galaxyLayout.gateSystem(seed, g, h), toG: h, toS: ST.galaxyLayout.gateSystem(seed, h, g),
                angle: ST.galaxyLayout.gateAngle(seed, g, h)
            };
        });
    }

    function generate(seed, g) {
        if (!ST.galaxyLayout || !ST.galaxyAttrs) {
            throw new Error('startrader: galaxy-layout.js and galaxy-attrs.js must be loaded before galaxy() is used');
        }
        const st = stub(seed, g);
        const lay = layout(seed, g);
        const gates = buildGates(seed, g, st);
        const gateSet = new Set(gates.map(function (x) { return x.s; }));
        const built = buildSystems(seed, g, st, lay, gateSet);
        const gal = {
            g: g, name: st.name, shape: st.shape, palette: st.palette, techBias: st.techBias, dangerBias: st.dangerBias,
            systems: built.systems, lanes: [], gates: gates, factions: [], clans: [], owner0: []
        };
        Object.defineProperty(gal, 'sites', { value: built.sites, enumerable: false });
        gal.lanes = ST.routes.mst(gal);
        const result = ST.factions.build(seed, gal);
        ST.galaxyAttrs.dockables(seed, gal, result.depth);
        ST.galaxyAttrs.security(seed, gal, result.depth);
        ST.factions.buildClans(seed, gal);
        ST.galaxyAttrs.blackMarkets(seed, gal);
        return gal;
    }

    function galaxy(seed, g) {
        if (!validG(g)) return null;
        const key = String(seed) + '|' + g;
        const hit = touch(galaxies, key);
        if (hit) return hit;
        return lru(galaxies, key, generate(String(seed), g), GALAXY_CACHE);
    }

    // ---- lookups ------------------------------------------------------------------------------

    function parseId(id) {
        const m = /^g(\d+)-s(\d+)(?:-b(\d+))?$/.exec(String(id));
        if (!m) return null;
        const g = Number(m[1]);
        const s = Number(m[2]);
        const b = m[3] === undefined ? null : Number(m[3]);
        if (String(g) !== m[1] || String(s) !== m[2] || (b !== null && String(b) !== m[3])) return null;
        return { g: g, s: s, b: b };
    }

    function system(seed, g, s) {
        const gal = galaxy(seed, g);
        return gal && Number.isInteger(s) && s >= 0 && s < gal.systems.length ? gal.systems[s] : null;
    }

    function bodyOf(seed, id) {
        const p = parseId(id);
        if (!p || p.b === null) return null;
        const sys = system(seed, p.g, p.s);
        return sys && p.b < sys.bodies.length ? sys.bodies[p.b] : null;
    }

    function dockables(sys) {
        return sys.bodies.filter(function (b) { return b.dock !== null; }).map(function (b) { return b.dock; });
    }

    function dock(seed, id) {
        const b = bodyOf(seed, id);
        return b ? b.dock : null;
    }

    function systemsNear(gal, s, radius) {
        const here = gal.systems[s];
        const out = [];
        for (let t = 0; t < gal.systems.length; t++) {
            if (t === s) continue;
            const d = ST.util.dist(here.x, here.y, gal.systems[t].x, gal.systems[t].y);
            if (d <= radius) out.push({ s: t, d: d });
        }
        out.sort(function (p, q) { return p.d - q.d || p.s - q.s; });
        return out.map(function (o) { return o.s; });
    }

    // ---- start docks (rule 19) ----------------------------------------------------------------

    const START_RULES = {
        trader: {
            filters: [
                function (d, sys, owned) { return owned && sys.security0 >= 4 && d.tech >= 5 && d.services.shipyard >= 1; },
                function (d, sys, owned) { return owned && sys.security0 >= 3 && d.tech >= 5 && d.services.shipyard >= 1; },
                function (d, sys, owned) { return owned; }
            ],
            score: function (d, sys) { return sys.traffic0 * 10 + d.tech; }
        },
        smuggler: {
            filters: [
                function (d, sys) { return sys.security0 <= 2 && d.services.blackMarket; },
                function (d, sys) { return sys.security0 <= 2; },
                function () { return true; }
            ],
            score: function (d, sys) { return -sys.security0 * 10 + d.pop; }
        },
        hunter: {
            filters: [
                function (d, sys) { return d.services.admin && sys.security0 >= 3 && d.tech >= 4; },
                function (d) { return d.services.admin; },
                function () { return true; }
            ],
            score: function (d, sys) { return d.tech * 10 + sys.traffic0; }
        }
    };

    function startDock(seed, scenario) {
        const gal = galaxy(seed, START_G);
        if (scenario === 'pirate') return gal.clans[0].havens[0];
        const rule = START_RULES[scenario] || START_RULES.trader;
        const all = [];
        for (let s = 0; s < gal.systems.length; s++) {
            const sys = gal.systems[s];
            for (let i = 0; i < sys.bodies.length; i++) {
                const d = sys.bodies[i].dock;
                if (d && d.clan === null) all.push({ d: d, sys: sys, owned: gal.owner0[s] >= 0 });
            }
        }
        for (let f = 0; f < rule.filters.length; f++) {
            let best = null;
            let bestScore = -Infinity;
            for (let i = 0; i < all.length; i++) {
                const c = all[i];
                if (!rule.filters[f](c.d, c.sys, c.owned)) continue;
                const score = rule.score(c.d, c.sys);
                if (score > bestScore) {
                    bestScore = score;
                    best = c;
                }
            }
            if (best) return best.d.id;
        }
        return all[0].d.id;
    }

    function clearCache() {
        universes.clear();
        layouts.clear();
        galaxies.clear();
        ['galaxyLayout', 'galaxyAttrs', 'routes', 'diplomacy'].forEach(function (k) {
            if (ST[k] && ST[k].clearCache) ST[k].clearCache();
        });
    }

    ST.galaxy = {
        START_G: START_G,
        SHAPES: SHAPES,
        STAR_CLASSES: STAR_CLASSES,
        BODY_KINDS: BODY_KINDS,
        GOVERNMENTS: GOVERNMENTS,
        ECONOMIES: ST.goods.ECONOMIES,
        universe: universe,
        stub: stub,
        layout: layout,
        galaxy: galaxy,
        system: system,
        dockables: dockables,
        dock: dock,
        body: bodyOf,
        parseId: parseId,
        systemsNear: systemsNear,
        startDock: startDock,
        hsl: hsl,
        clearCache: clearCache
    };
})(typeof window !== 'undefined' ? window : globalThis);
