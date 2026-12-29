/* StarTrader course: the set course (world.course), the universe path search and gate plans. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MAX_PATH = 64;
    const MAX_G = 63;
    const CACHE_MAX = 512;
    const pathCache = new Map();

    function isInt(v) {
        return typeof v === 'number' && Number.isInteger(v);
    }

    function validG(v) {
        return isInt(v) && v >= 0 && v <= MAX_G;
    }

    function validPath(path) {
        if (!Array.isArray(path) || path.length === 0 || path.length > MAX_PATH) return false;
        for (let i = 0; i < path.length; i++) if (!isInt(path[i]) || path[i] < 0) return false;
        return true;
    }

    function get(world) {
        return world && world.course ? world.course : null;
    }

    // The path covers one galaxy. The optional final stop survives gates and detours.
    function destination(world, course = get(world)) {
        if (!course || typeof course.target !== 'string' || course.target.length > 32) return null;
        const id = ST.galaxy.parseId(course.target);
        const local = course.toG === null;
        if (!id || id.g !== (local ? course.g : course.toG) || (local && id.s !== course.path[course.path.length - 1])) return null;
        return id.b === null ? ST.galaxy.system(world.seed, id.g, id.s) : ST.galaxy.body(world.seed, course.target);
    }

    function set(world, course) {
        const loc = world && world.loc;
        if (!loc || !course || typeof course !== 'object') throw new Error('course');
        if (!validG(course.g) || course.g !== loc.g) throw new Error('course');
        if (!validPath(course.path) || course.path[0] !== loc.s) throw new Error('course');
        const toG = course.toG === undefined || course.toG === null ? null : course.toG;
        if (toG !== null && !validG(toG)) throw new Error('course');
        const next = { g: course.g, path: course.path.slice(), toG: toG, day: world.day };
        if (course.target !== undefined) {
            next.target = course.target;
            if (!destination(world, next)) throw new Error('course');
        }
        world.course = next;
    }

    function clear(world) {
        if (world) world.course = null;
    }

    function plot(world, target) {
        const loc = world.loc;
        const id = ST.galaxy.parseId(target);
        if (!id || target === loc.dock || (id.b === null && id.g === loc.g && id.s === loc.s)) return false;
        const dest = id.b === null ? ST.galaxy.system(world.seed, id.g, id.s) : ST.galaxy.body(world.seed, target);
        if (!dest) return false;
        const toG = id.g === loc.g ? null : id.g;
        const plan = toG === null ? ST.routes.plan(ST.world.galaxy(world), loc.s, id.s, shipStats(world)) : gatePlan(world, loc.g, loc.s, toG);
        if (!plan || plan.ok === false || !validPath(plan.path)) return false;
        set(world, { g: loc.g, path: plan.path, toG: toG, target: target });
        return true;
    }

    /** Breadth-first search over the galaxy links, neighbours in ascending g. */
    function galaxyPath(universe, fromG, toG) {
        if (!universe || !Array.isArray(universe.galaxies)) return null;
        const n = universe.galaxies.length;
        if (!isInt(fromG) || !isInt(toG) || fromG < 0 || toG < 0 || fromG >= n || toG >= n) return null;
        if (fromG === toG) return [fromG];
        const key = universe.key + '|' + fromG + '|' + toG;
        if (pathCache.has(key)) {
            const hit = pathCache.get(key);
            return hit ? hit.slice() : null;
        }
        const prev = new Array(n).fill(-1);
        const seen = new Array(n).fill(false);
        const queue = [fromG];
        seen[fromG] = true;
        let found = false;
        for (let head = 0; head < queue.length && !found; head++) {
            const at = queue[head];
            const links = (universe.galaxies[at].links || []).slice().sort(function (a, b) { return a - b; });
            for (let i = 0; i < links.length; i++) {
                const nb = links[i];
                if (seen[nb]) continue;
                seen[nb] = true;
                prev[nb] = at;
                if (nb === toG) {
                    found = true;
                    break;
                }
                queue.push(nb);
            }
        }
        let result = null;
        if (found) {
            result = [toG];
            for (let at = toG; at !== fromG; at = prev[at]) result.push(prev[at]);
            result.reverse();
        }
        if (pathCache.size >= CACHE_MAX) pathCache.delete(pathCache.keys().next().value);
        pathCache.set(key, result ? result.slice() : null);
        return result;
    }

    function shipStats(world) {
        try {
            return ST.ships && ST.ships.stats && world.player ? ST.ships.stats(world.player.ship) : null;
        } catch (e) {
            return null;
        }
    }

    /** The fewest-jump route inside galaxy g to a gate that leads towards galaxy toG. */
    function gatePlan(world, g, fromS, toG) {
        if (!world || !ST.galaxy || !ST.routes) return null;
        const universe = ST.galaxy.universe(world.seed);
        const gp = galaxyPath(universe, g, toG);
        if (!gp || gp.length < 2) return null;
        const nextG = gp[1];
        const galaxy = ST.galaxy.galaxy(world.seed, g);
        if (!galaxy || !galaxy.systems[fromS]) return null;
        const stats = shipStats(world);
        let best = null;
        for (let i = 0; i < galaxy.gates.length; i++) {
            const gate = galaxy.gates[i];
            if (gate.toG !== nextG) continue;
            let path;
            if (gate.s === fromS) {
                path = [fromS];
            } else {
                const route = ST.routes.plan(galaxy, fromS, gate.s, stats);
                if (!route || !route.ok) continue;
                path = route.path.slice();
            }
            const jumps = path.length - 1;
            if (!best || jumps < best.jumps || (jumps === best.jumps && gate.s < best.gate.s)) {
                best = { gate: gate, path: path, jumps: jumps };
            }
        }
        return best;
    }

    /** Whether the ship can jump from a to b in galaxy g by range (fuel is not looked at: it is refilled at a port). True when unknown. */
    function hopFlyable(world, g, a, b) {
        const stats = shipStats(world);
        if (!stats || !ST.galaxy || !ST.routes) return true;
        const galaxy = ST.galaxy.galaxy(world.seed, g);
        if (!galaxy || !galaxy.systems[a] || !galaxy.systems[b]) return true;
        return ST.routes.check(galaxy, a, b, stats).reason !== 'range';
    }

    /**
     * What the rest of the stored course asks of the current ship: fuel (the sum over the hops still to fly), the fuel aboard, short
     * (the tanks cannot carry it) and blocked (a hop is out of the ship's range). Null without a course on the ship's own path.
     */
    function outlook(world) {
        const c = get(world);
        const L = world && world.loc;
        if (!c || !L || L.g !== c.g || !ST.galaxy || !ST.routes) return null;
        const i = c.path.indexOf(L.s);
        if (i < 0) return null;
        const galaxy = ST.galaxy.galaxy(world.seed, c.g);
        if (!galaxy) return null;
        const stats = shipStats(world);
        let fuel = 0;
        let blocked = false;
        for (let k = i; k < c.path.length - 1; k++) {
            if (!galaxy.systems[c.path[k]] || !galaxy.systems[c.path[k + 1]]) continue;
            const r = ST.routes.check(galaxy, c.path[k], c.path[k + 1], stats);
            fuel += r.fuel;
            if (stats && r.reason === 'range') blocked = true;
        }
        const ship = world.player && world.player.ship;
        const have = ship && Number.isFinite(ship.fuel) ? ship.fuel : Infinity;
        return { fuel: Math.round(fuel * 100) / 100, have: have, short: fuel > have + 1e-9, blocked: blocked };
    }

    function nextHop(world) {
        const c = get(world);
        const L = world && world.loc;
        if (!c || !L || c.g !== L.g) return null;
        const i = c.path.indexOf(L.s);
        if (i < 0) return null;
        if (i < c.path.length - 1) return { kind: 'jump', s: c.path[i + 1] };
        if (c.toG === null || c.toG === undefined) return null;
        const gp = galaxyPath(ST.galaxy.universe(world.seed), L.g, c.toG);
        if (!gp || gp.length < 2) return null;
        const galaxy = ST.galaxy.galaxy(world.seed, L.g);
        const gate = galaxy ? ST.routes.gateOf(galaxy, L.s) : null;
        if (gate && gate.toG === gp[1]) return { kind: 'gate', s: L.s, toG: gp[1] };
        return null;
    }

    /**
     * The numbers of the stored course, every one read from the stored path: total (jumps along the whole stored path), jumps (jumps
     * still to fly along it from where the ship is), hops (gate hops still to go to the target galaxy; 0 for a course inside a galaxy)
     * and toG. Null without a course.
     */
    function counts(world) {
        const c = get(world);
        const L = world && world.loc;
        if (!c || !L) return null;
        const here = L.g === c.g ? c.path.indexOf(L.s) : -1;
        const total = c.path.length - 1;
        const jumps = L.g === c.g ? Math.max(0, total - Math.max(here, 0)) : 0;
        let hops = 0;
        if (c.toG !== null && c.toG !== undefined && ST.galaxy) {
            const gp = galaxyPath(ST.galaxy.universe(world.seed), L.g, c.toG);
            hops = gp ? gp.length - 1 : 0;
        }
        return { total: total, jumps: jumps, hops: hops, toG: c.toG === undefined ? null : c.toG };
    }

    function replan(world, plan, toG) {
        if (!plan) {
            clear(world);
            return 'lost';
        }
        try {
            set(world, { g: world.loc.g, path: plan.path, toG: toG, target: world.course.target });
        } catch (e) {
            clear(world);
            return 'lost';
        }
        return 'replanned';
    }

    function step(world) {
        const c = get(world);
        if (!c) return 'none';
        const L = world.loc;
        const len = c.path.length;
        if (L.g !== c.g) {
            if (c.toG !== null && L.g === c.toG) {
                if (c.target) {
                    const dest = ST.galaxy.parseId(c.target);
                    if (dest.s !== L.s || dest.b !== null) {
                        const route = ST.routes.plan(ST.world.galaxy(world), L.s, dest.s, shipStats(world));
                        return replan(world, route.ok ? route : null, null);
                    }
                }
                clear(world);
                return 'arrived';
            }
            if (c.toG === null) {
                clear(world);
                return 'lost';
            }
            return replan(world, gatePlan(world, L.g, L.s, c.toG), c.toG);
        }
        const i = c.path.indexOf(L.s);
        if (i === len - 1 && c.toG === null) {
            if (c.target && c.target !== L.dock && ST.galaxy.parseId(c.target).b !== null) return 'onroute';
            clear(world);
            return 'arrived';
        }
        // on the path: the stored course stays while the ship can still fly its next hop (a shorter-range hull bought or flown after
        // setting the course makes the hop impossible, and then the rest of the course is planned again with this ship)
        if (i >= 0 && (i === len - 1 || hopFlyable(world, L.g, c.path[i], c.path[i + 1]))) return 'onroute';
        if (c.toG === null) {
            const galaxy = ST.galaxy.galaxy(world.seed, L.g);
            const route = galaxy ? ST.routes.plan(galaxy, L.s, c.path[len - 1], shipStats(world)) : null;
            return replan(world, route && route.ok ? route : null, null);
        }
        return replan(world, gatePlan(world, L.g, L.s, c.toG), c.toG);
    }

    /**
     * A stored course is kept only when every entry exists in the universe the world names: the galaxy index inside the
     * universe, each system index inside that galaxy's system count and the gate target inside the universe. Without a
     * world (or without the galaxy module) only the shape is checked.
     */
    function sanitize(value, world) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
        if (!validG(value.g) || !validPath(value.path)) return null;
        const toG = value.toG === undefined ? null : value.toG;
        if (toG !== null && !validG(toG)) return null;
        if (typeof value.day !== 'number' || !Number.isFinite(value.day)) return null;
        if (world && typeof world.seed === 'string' && ST.galaxy && typeof ST.galaxy.universe === 'function' && typeof ST.galaxy.galaxy === 'function') {
            let ok = false;
            try {
                const universe = ST.galaxy.universe(world.seed);
                const count = universe && Array.isArray(universe.galaxies) ? universe.galaxies.length : 0;
                if (value.g < count && (toG === null || toG < count)) {
                    const gal = ST.galaxy.galaxy(world.seed, value.g);
                    const n = gal && Array.isArray(gal.systems) ? gal.systems.length : 0;
                    ok = n > 0 && value.path.every(function (s) { return s < n; });
                }
            } catch (e) {
                ok = false;
            }
            if (!ok) return null;
        }
        const clean = { g: value.g, path: value.path.slice(), toG: toG, day: value.day };
        if (value.target !== undefined && world && ST.galaxy) {
            clean.target = value.target;
            if (!destination(world, clean)) return null;
        }
        return clean;
    }

    ST.course = {
        get: get,
        destination: destination,
        plot: plot,
        set: set,
        clear: clear,
        nextHop: nextHop,
        counts: counts,
        outlook: outlook,
        step: step,
        galaxyPath: galaxyPath,
        gatePlan: gatePlan,
        sanitize: sanitize
    };
})(typeof window !== 'undefined' ? window : globalThis);
