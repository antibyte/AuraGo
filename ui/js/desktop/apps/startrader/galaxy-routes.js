/* StarTrader galaxy-routes: jump rules, hyperlanes, territory graph, route planner and gate fees. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const LANE_FUEL_DIST = 60;
    const TERRITORY_RANGE = 120;
    const GRID = 110;
    const CACHE_MAX = 3;
    const caches = new Map();

    function cacheOf(galaxy) {
        let c = caches.get(galaxy);
        if (c) {
            caches.delete(galaxy);
            caches.set(galaxy, c);
            return c;
        }
        c = { grid: null, adj: null, laneSets: null };
        caches.set(galaxy, c);
        if (caches.size > CACHE_MAX) caches.delete(caches.keys().next().value);
        return c;
    }

    function distance(galaxy, a, b) {
        const sa = galaxy.systems[a];
        const sb = galaxy.systems[b];
        const dx = sb.x - sa.x;
        const dy = sb.y - sa.y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    function jumpDays(d) {
        return 1 + d / 40;
    }

    function ceilFuel(x) {
        return Math.ceil(x * 100 - 1e-9) / 100;
    }

    // ---- lanes ------------------------------------------------------------------------------

    function mst(galaxy) {
        const sys = galaxy.systems;
        const n = sys.length;
        const inTree = new Array(n).fill(false);
        const best = new Array(n).fill(Infinity);
        const from = new Array(n).fill(-1);
        const lanes = [];
        inTree[0] = true;
        for (let t = 1; t < n; t++) {
            const dx = sys[t].x - sys[0].x;
            const dy = sys[t].y - sys[0].y;
            best[t] = dx * dx + dy * dy;
            from[t] = 0;
        }
        for (let step = 1; step < n; step++) {
            let pick = -1;
            for (let t = 0; t < n; t++) {
                if (inTree[t]) continue;
                if (pick < 0 || best[t] < best[pick] ||
                    (best[t] === best[pick] && (from[t] < from[pick] || (from[t] === from[pick] && t < pick)))) pick = t;
            }
            inTree[pick] = true;
            lanes.push(from[pick] < pick ? [from[pick], pick] : [pick, from[pick]]);
            for (let t = 0; t < n; t++) {
                if (inTree[t]) continue;
                const dx = sys[t].x - sys[pick].x;
                const dy = sys[t].y - sys[pick].y;
                const d2 = dx * dx + dy * dy;
                if (d2 < best[t] || (d2 === best[t] && pick < from[t])) {
                    best[t] = d2;
                    from[t] = pick;
                }
            }
        }
        lanes.sort(function (p, q) { return p[0] - q[0] || p[1] - q[1]; });
        return lanes;
    }

    function laneSets(galaxy) {
        const c = cacheOf(galaxy);
        if (!c.laneSets) {
            const sets = galaxy.systems.map(function () { return new Set(); });
            for (let i = 0; i < galaxy.lanes.length; i++) {
                sets[galaxy.lanes[i][0]].add(galaxy.lanes[i][1]);
                sets[galaxy.lanes[i][1]].add(galaxy.lanes[i][0]);
            }
            c.laneSets = sets;
        }
        return c.laneSets;
    }

    function adjacency(galaxy) {
        const c = cacheOf(galaxy);
        if (c.adj) return c.adj;
        const n = galaxy.systems.length;
        const sets = laneSets(galaxy).map(function (set) { return new Set(set); });
        const lim = TERRITORY_RANGE * TERRITORY_RANGE;
        for (let a = 0; a < n; a++) {
            for (let b = a + 1; b < n; b++) {
                const dx = galaxy.systems[b].x - galaxy.systems[a].x;
                const dy = galaxy.systems[b].y - galaxy.systems[a].y;
                if (dx * dx + dy * dy <= lim) {
                    sets[a].add(b);
                    sets[b].add(a);
                }
            }
        }
        c.adj = sets.map(function (set) { return Array.from(set).sort(function (p, q) { return p - q; }); });
        return c.adj;
    }

    function gridOf(galaxy) {
        const c = cacheOf(galaxy);
        if (c.grid) return c.grid;
        const cells = new Map();
        for (let s = 0; s < galaxy.systems.length; s++) {
            const key = Math.floor(galaxy.systems[s].x / GRID) * 64 + Math.floor(galaxy.systems[s].y / GRID);
            const list = cells.get(key);
            if (list) list.push(s);
            else cells.set(key, [s]);
        }
        c.grid = cells;
        return cells;
    }

    // ---- jump rules -------------------------------------------------------------------------

    function statsOf(shipStats) {
        const range = shipStats && Number.isFinite(shipStats.range) ? shipStats.range : 0;
        const rate = shipStats && Number.isFinite(shipStats.fuelRate) ? shipStats.fuelRate : 1;
        return { range: range, rate: rate };
    }

    /** Fuel and flags of one hop, or null when the pair cannot be jumped with this range. */
    function hopCost(d, isLane, st) {
        const free = d <= st.range + 1e-9;
        if (!isLane && !free) return null;
        const laneFuel = ceilFuel(st.rate * Math.min(d, LANE_FUEL_DIST));
        const freeFuel = ceilFuel(st.rate * d);
        if (isLane && (!free || laneFuel <= freeFuel)) return { fuel: laneFuel, lane: true };
        return { fuel: freeFuel, lane: false };
    }

    function check(galaxy, a, b, shipStats, fuel) {
        const st = statsOf(shipStats);
        if (a === b) return { ok: false, reason: 'same', distance: 0, fuel: 0, days: 0, lane: false };
        const d = distance(galaxy, a, b);
        const isLane = laneSets(galaxy)[a].has(b);
        const cost = hopCost(d, isLane, st);
        const days = jumpDays(d);
        if (!cost) {
            return { ok: false, reason: 'range', distance: d, fuel: ceilFuel(st.rate * d), days: days, lane: false };
        }
        const have = Number.isFinite(fuel) ? fuel : Infinity;
        if (have < cost.fuel - 1e-9) {
            return { ok: false, reason: 'fuel', distance: d, fuel: cost.fuel, days: days, lane: cost.lane };
        }
        return { ok: true, reason: null, distance: d, fuel: cost.fuel, days: days, lane: cost.lane };
    }

    function neighbors(galaxy, s, shipStats) {
        const st = statsOf(shipStats);
        const sets = laneSets(galaxy);
        const cells = gridOf(galaxy);
        const here = galaxy.systems[s];
        const reach = Math.ceil(st.range / GRID);
        const cx = Math.floor(here.x / GRID);
        const cy = Math.floor(here.y / GRID);
        const found = new Set(sets[s]);
        for (let ix = cx - reach; ix <= cx + reach; ix++) {
            for (let iy = cy - reach; iy <= cy + reach; iy++) {
                const list = cells.get(ix * 64 + iy);
                if (!list) continue;
                for (let k = 0; k < list.length; k++) {
                    if (list[k] === s) continue;
                    if (distance(galaxy, s, list[k]) <= st.range + 1e-9) found.add(list[k]);
                }
            }
        }
        const hops = [];
        found.forEach(function (t) {
            const d = distance(galaxy, s, t);
            const cost = hopCost(d, sets[s].has(t), st);
            if (cost) hops.push({ from: s, to: t, distance: d, fuel: cost.fuel, days: jumpDays(d), lane: cost.lane });
        });
        hops.sort(function (p, q) { return p.distance - q.distance || p.to - q.to; });
        return hops;
    }

    // ---- route planner (rule 7) ---------------------------------------------------------------

    function emptyRoute(ok, path) {
        return { ok: ok, path: path, hops: [], jumps: 0, fuel: 0, days: 0 };
    }

    function plan(galaxy, from, to, shipStats, opts) {
        if (from === to) return emptyRoute(true, [from]);
        const n = galaxy.systems.length;
        const avoid = new Set(opts && opts.avoid ? opts.avoid : []);
        // Port comparisons and job boards ask for many paths with the same ship.
        // Keep only one drive configuration per cached galaxy. Avoidance belongs
        // to the current search and must never affect these local connections.
        const config = statsOf(shipStats);
        const cache = cacheOf(galaxy);
        let routes = cache.routes;
        if (!routes || routes.range !== config.range || routes.rate !== config.rate) {
            routes = cache.routes = { range: config.range, rate: config.rate, bySystem: [] };
        }
        const jumps = new Array(n).fill(Infinity);
        const cents = new Array(n).fill(Infinity);
        const pred = new Array(n).fill(-1);
        const hopOf = new Array(n).fill(null);
        const done = new Array(n).fill(false);
        jumps[from] = 0;
        cents[from] = 0;
        for (;;) {
            let u = -1;
            for (let t = 0; t < n; t++) {
                if (done[t] || jumps[t] === Infinity) continue;
                if (u < 0 || jumps[t] < jumps[u] || (jumps[t] === jumps[u] && cents[t] < cents[u])) u = t;
            }
            if (u < 0 || u === to) break;
            done[u] = true;
            if (u !== from && avoid.has(u)) continue;
            const hops = routes.bySystem[u] || (routes.bySystem[u] = neighbors(galaxy, u, shipStats));
            for (let i = 0; i < hops.length; i++) {
                const h = hops[i];
                if (done[h.to]) continue;
                const nj = jumps[u] + 1;
                const nc = cents[u] + Math.round(h.fuel * 100);
                const better = nj < jumps[h.to] || (nj === jumps[h.to] && (nc < cents[h.to] ||
                    (nc === cents[h.to] && u < pred[h.to])));
                if (better) {
                    jumps[h.to] = nj;
                    cents[h.to] = nc;
                    pred[h.to] = u;
                    hopOf[h.to] = h;
                }
            }
        }
        if (jumps[to] === Infinity) return emptyRoute(false, []);
        const path = [to];
        const hops = [];
        for (let at = to; at !== from; at = pred[at]) {
            hops.push({ ...hopOf[at] }); // callers may annotate a returned itinerary
            path.push(pred[at]);
        }
        path.reverse();
        hops.reverse();
        let fuel = 0;
        let days = 0;
        for (let i = 0; i < hops.length; i++) {
            fuel += hops[i].fuel;
            days += hops[i].days;
        }
        return { ok: true, path: path, hops: hops, jumps: hops.length, fuel: Math.round(fuel * 100) / 100, days: days };
    }

    // ---- gates ------------------------------------------------------------------------------

    function gateOf(galaxy, s) {
        for (let i = 0; i < galaxy.gates.length; i++) if (galaxy.gates[i].s === s) return galaxy.gates[i];
        return null;
    }

    function gateRadius(system) {
        const outer = system.bodies.reduce(function (r, body) { return Math.max(r, body.orbit); }, 0);
        return Math.min(19800, outer + 2000);
    }

    function gateFee(seed, g, toG) {
        const u = ST.rng.stream(seed, 'gatefee', Math.min(g, toG), Math.max(g, toG)).next();
        const stub = ST.galaxy.stub(seed, toG);
        const danger = stub ? stub.dangerBias : 0;
        const fee = Math.round(500 * (1 + 0.5 * danger) * (0.8 + 0.4 * u) / 10) * 10;
        return ST.util.clamp(fee, 400, 900);
    }

    ST.routes = {
        LANE_FUEL_DIST: LANE_FUEL_DIST,
        TERRITORY_RANGE: TERRITORY_RANGE,
        mst: mst,
        adjacency: adjacency,
        distance: distance,
        jumpDays: jumpDays,
        check: check,
        neighbors: neighbors,
        plan: plan,
        gateOf: gateOf,
        gateRadius: gateRadius,
        gateFee: gateFee,
        clearCache: function () { caches.clear(); }
    };
})(typeof window !== 'undefined' ? window : globalThis);
