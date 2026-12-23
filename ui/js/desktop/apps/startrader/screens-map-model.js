/* StarTrader screens-map-model: pure models of the star map screen (system panel, mining field and lair, tooltip, search). DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MAX_RESULTS = 8;
    const CHEAP_ROWS = 6;
    const DEAR_ROWS = 3;
    const NAME_INDEX_MAX = 4;
    const nameIndex = new Map();

    function safe(fn, fallback) {
        try {
            return fn();
        } catch (e) {
            return fallback;
        }
    }

    function diploFor(world, g) {
        if (g === world.loc.g && ST.world && ST.world.diplo) {
            const live = safe(function () { return ST.world.diplo(world); }, null);
            if (live) return live;
        }
        return world.diplo && world.diplo[g] ? world.diplo[g] : null;
    }

    function shipStats(world) {
        return safe(function () { return ST.ships.stats(world.player.ship); }, null);
    }

    function ownerFaction(world, galaxy, state, s) {
        const idx = state && ST.diplomacy ? ST.diplomacy.ownerOf(state, s) : (galaxy.owner0 ? galaxy.owner0[s] : -1);
        if (typeof idx !== 'number' || idx < 0) return null;
        const list = ST.factions.list(world.seed, galaxy.g);
        return list[idx] || null;
    }

    function priceRows(world, entry) {
        const goods = ST.goods.LIST;
        const buys = [];
        const sells = [];
        goods.forEach(function (item) {
            const b = entry.buy ? entry.buy[item.id] : undefined;
            const s = entry.sell ? entry.sell[item.id] : undefined;
            if (typeof b === 'number' && b > 0) buys.push({ id: item.id, v: b / item.base });
            if (typeof s === 'number' && s > 0) sells.push({ id: item.id, v: s / item.base });
        });
        buys.sort(function (a, b) { return a.v - b.v || (a.id < b.id ? -1 : 1); });
        sells.sort(function (a, b) { return b.v - a.v || (a.id < b.id ? -1 : 1); });
        const ids = [];
        buys.slice(0, CHEAP_ROWS).forEach(function (e) { ids.push(e.id); });
        sells.slice(0, DEAR_ROWS).forEach(function (e) { if (ids.indexOf(e.id) < 0) ids.push(e.id); });
        return ids.map(function (id) {
            const b = entry.buy ? entry.buy[id] : undefined;
            const s = entry.sell ? entry.sell[id] : undefined;
            return { id: id, buy: typeof b === 'number' && b > 0 ? b : null, sell: typeof s === 'number' && s > 0 ? s : null };
        });
    }

    function panel(world, g, s) {
        const galaxy = ST.galaxy.galaxy(world.seed, g);
        const system = galaxy && galaxy.systems[s];
        if (!system) return null;
        const state = diploFor(world, g);
        const known = world.known && world.known[g];
        const visited = !!(known && known.visited && known.visited.indexOf(s) >= 0) || (world.loc.g === g && world.loc.s === s);
        const security = state && ST.diplomacy ? ST.diplomacy.security(world.seed, state, s) : system.security0;
        const traffic = state && ST.diplomacy ? ST.diplomacy.traffic(world.seed, state, s) : system.traffic0;
        const docks = ST.galaxy.dockables(system).map(function (dock) {
            const entry = known && known.prices ? known.prices[dock.id] : null;
            let prices = null;
            if (entry) prices = { day: entry.day, age: Math.max(0, world.day - entry.day), rows: priceRows(world, entry) };
            return { dock: dock, prices: prices };
        });
        let gate = null;
        const info = system.gate && ST.routes ? ST.routes.gateOf(galaxy, s) : null;
        if (info) {
            const stub = ST.galaxy.stub(world.seed, info.toG);
            const pass = !!(world.player && world.player.passes && world.player.passes.gate);
            gate = { toG: info.toG, toName: stub ? stub.name : '', fee: pass ? null : ST.routes.gateFee(world.seed, g, info.toG) };
        }
        return {
            system: system, owner: ownerFaction(world, galaxy, state, s), security: security, traffic: traffic, visited: visited,
            bodies: system.bodies.map(function (b) { return { body: b, kindKey: 'startrader.body.' + b.kind, dock: b.dock }; }),
            docks: docks, gate: gate, poi: g === world.loc.g ? poiOf(world, s) : null
        };
    }

    // The three goods an economy makes cheap (top production) and the three it pays most for (top consumption), ties by id.
    function econHint(econ) {
        const top = function (field) {
            return ST.goods.LIST.filter(function (c) { return (c[field][econ] || 0) > 0; }).sort(function (a, b) {
                return c2(b, field, econ) - c2(a, field, econ) || (a.id < b.id ? -1 : 1);
            }).slice(0, 3).map(function (c) { return c.id; });
        };
        return { cheap: top('prod'), dear: top('cons') };
    }

    function c2(c, field, econ) { return c[field][econ] || 0; }

    // The legend text of one economy: "Cheap: a, b, c. Dear: d, e, f." (F is the filler of the screen; without it the template is replaced by hand).
    function econLabel(econ, T, F) {
        const h = econHint(econ);
        const names = function (ids) { return ids.map(function (id) { return T(ST.goods.nameKey(id)); }).join(', '); };
        const params = { cheap: names(h.cheap), dear: names(h.dear) };
        if (typeof F === 'function') return F('startrader.map.econ_hint', params);
        return String(T('startrader.map.econ_hint')).replace('{cheap}', params.cheap).replace('{dear}', params.dear);
    }

    // The points of interest of a system in this 5-day window (stub-safe: the traffic module may not offer a plan).
    function poiOf(world, s) {
        const t = ST.simTraffic;
        if (!t || typeof t.poiPlan !== 'function') return null;
        const plan = safe(function () { return t.poiPlan(world.seed, world.loc.g, s, Math.floor(world.day)); }, null);
        return plan && (plan.storm || plan.debris) ? { storm: !!plan.storm, debris: !!plan.debris } : null;
    }

    // ---- the mining field and the lair of a legend ----------------------------------------------------------------------
    // In flight both are read from the simulation. In port and for other systems of the own galaxy the same placement rules run on a
    // quiet copy of the system (bodies, storm, no ships), so the chart shows them where the flight will find them.
    const QUIET_MAX = 60;
    const LAIRS = 6;
    const FINEST = ['gem', 'crystal', 'ice', 'ore'];
    const RICH_CRYSTALS = 5;
    const quietCache = new Map();

    function live(sim, g, s) {
        return !!(sim && sim.g === g && sim.s === s && sim.info && Array.isArray(sim.bodies));
    }

    function quietSim(world, g, s) {
        const system = ST.galaxy.system(world.seed, g, s);
        const galaxy = system ? ST.galaxy.galaxy(world.seed, g) : null;
        if (!galaxy) return null;
        const bodies = [{ id: system.id + '-star', kind: 'star', x: 0, y: 0, r: system.star.radius, land: 0, dock: false }];
        let far = 0;
        let reach = 0;
        system.bodies.forEach(function (b) {
            const x = b.orbit * Math.cos(b.angle);
            const y = b.orbit * Math.sin(b.angle);
            far = Math.max(far, Math.hypot(x, y));
            reach = Math.max(reach, Math.hypot(x, y) + b.radius);
            bodies.push({ id: b.id, kind: b.kind, x: x, y: y, r: b.radius, land: b.radius + ST.sim.C.LAND_PAD, dock: !!b.dock });
        });
        const gate = system.gate ? ST.routes.gateOf(galaxy, s) : null;
        if (gate) {
            const rad = Math.min(19800, far + 2000);
            bodies.push({ id: system.id + '-gate', kind: 'gate', x: Math.cos(gate.angle) * rad, y: Math.sin(gate.angle) * rad, r: 120, land: 600, dock: false });
        }
        const sim = {
            g: g, s: s, t: 0, tick: 0, nextId: 2, playerId: 1, target: 0, bodies: bodies, ents: [], shots: [], pods: [], events: [],
            nav: { kind: 'quiet', id: null, x: 0, y: 0 }, pois: null, field: null, lair: null, rockTarget: null, flags: { warnT: {} },
            info: {
                seed: world.seed, systemId: system.id, belt: system.belt ? { r0: system.belt.r0, r1: system.belt.r1 } : null,
                ring: ST.util.clamp(reach + 2600, 4000, 19800)
            }
        };
        ST.simTraffic.placePois(sim, world, null);
        ST.simMining.place(sim, world);
        // the ship leaves its port on the side away from the star: a lair keeps its distance from there
        const port = world.loc.dock && g === world.loc.g && s === world.loc.s ? bodies.find(function (b) { return b.id === world.loc.dock; }) : null;
        const out = port ? 1 + (port.land + 60) / (Math.hypot(port.x, port.y) || 1) : 0;
        sim.ents.push(port ? { x: port.x * out, y: port.y * out } : { x: 1e7, y: 1e7 });
        if (ST.legends) ST.legends.onCreate(sim, world);
        return sim;
    }

    function quiet(world, g, s) {
        const f = world.flags || {};
        const id = 'g' + g + '-s' + s;
        const parts = [world.seed, id, Math.floor((Number(world.day) || 0) / ST.simMining.M.WINDOW), f['mine.' + id], f['salvage.' + id], f.lgHunt, g === world.loc.g && s === world.loc.s ? world.loc.dock : ''];
        for (let i = 1; i <= LAIRS; i++) parts.push(f['lg' + i], f['lgSys' + i]);
        const key = parts.join('|');
        if (!quietCache.has(key)) {
            if (quietCache.size >= QUIET_MAX) quietCache.clear();
            quietCache.set(key, safe(function () { return quietSim(world, g, s); }, null));
        }
        return quietCache.get(key);
    }

    // How many seconds the ship's fixed guns need for a rock of the commonest kind, now and with a mining laser.
    function drill(world) {
        const M = ST.simMining.M;
        const speed = function (item) {
            const w = item.weapon;
            return w ? w.dmg * (w.kind === 'beam' ? 1 : w.rate) * (item.id === 'mining_laser' ? M.LASER : 1) : 0;
        };
        const laser = ST.equipment.get('mining_laser');
        let now = 0;
        let has = false;
        ST.ships.fittedItems(world.player.ship).forEach(function (e) {
            if (e.slot !== 'primary') return;
            now += speed(e.item);
            if (e.item.id === 'mining_laser') has = true;
        });
        const hp = ST.simMining.KINDS.ore.hp;
        const secs = function (dps) { return dps > 0 ? Math.max(2, Math.round(hp / dps)) : null; };
        return { has: has, now: secs(now), laser: secs(speed(laser)), price: laser.price, icon: laser.icon };
    }

    // The mining field of a system, or null: where it lies, what is left in it, how dangerous the neighbourhood is and when the next one comes.
    function fieldOf(world, g, s, sim) {
        if (!ST.simMining || g !== world.loc.g) return null;
        const base = quiet(world, g, s);
        const here = live(sim, g, s) ? sim : base;
        const field = here && here.field;
        if (!field) return null;
        const own = field.rocks.filter(function (k) { return k.bit >= 0 && k.state === 'whole'; });
        const all = safe(function () {
            const full = Object.assign({}, base, { events: [] });
            ST.simMining.place(full, { day: world.day, flags: {} });
            return full.field ? full.field.rocks.length : 0;
        }, 0);
        if (!all && !own.length) return null;
        const count = {};
        own.forEach(function (k) { count[k.kind] = (count[k.kind] || 0) + 1; });
        const kinds = FINEST.filter(function (k) { return count[k]; }).map(function (k) { return { kind: k, commodity: ST.simMining.KINDS[k].commodity, count: count[k] }; });
        const stub = ST.galaxy.stub(world.seed, g);
        const state = diploFor(world, g);
        const security = state ? ST.diplomacy.security(world.seed, state, s) : ST.galaxy.system(world.seed, g, s).security0;
        const window = ST.simMining.M.WINDOW;
        return {
            x: field.x, y: field.y, r: field.r, live: here === sim, rocks: own, left: own.length, total: Math.max(all, own.length), kinds: kinds,
            volatile: own.filter(function (k) { return k.volatile; }).length, rich: !!count.gem || (count.crystal || 0) >= RICH_CRYSTALS,
            danger: ST.simTraffic.danger(security, stub ? stub.dangerBias : 0.5, (world.settings && world.settings.difficulty) || 'normal'),
            days: Math.max(1, Math.ceil(window - (Number(world.day) || 0) % window))
        };
    }

    // The lair the captain knows in this system, or null: { id, x, y, r, live, name, poster }.
    function lairOf(world, g, s, sim) {
        if (!ST.legends) return null;
        const own = lairMarks(world, g).filter(function (m) { return m.s === s && m.kind === 'lair'; });
        if (!own.length) return null;
        const flying = live(sim, g, s);
        const lair = flying ? sim.lair : (quiet(world, g, s) || {}).lair;
        if (!lair || lair.state === 'dead') return null;
        const mark = own.find(function (m) { return m.id === lair.legend; });
        if (!mark) return null;
        const poster = safe(function () { return ST.legends.posters(world); }, []).find(function (p) { return p.id === mark.id; });
        return { id: mark.id, x: lair.x, y: lair.y, r: lair.r, live: flying, name: mark.name, hunted: mark.hunted, poster: poster || null };
    }

    // What the captain knows about the legends in one galaxy: [{ id, s, kind: 'region' | 'lair', hunted, name }].
    function lairMarks(world, g) {
        if (!ST.legends) return [];
        return safe(function () { return ST.legends.marks(world); }, []).filter(function (m) { return m.g === g; });
    }

    function tooltip(world, g, s) {
        const galaxy = ST.galaxy.galaxy(world.seed, g);
        const system = galaxy && galaxy.systems[s];
        const model = { name: system ? system.name : '', dist: null, days: null, fuel: null, check: null };
        if (!system || g !== world.loc.g) return model;
        const stats = shipStats(world);
        const dist = ST.routes.distance(galaxy, world.loc.s, s);
        const check = ST.routes.check(galaxy, world.loc.s, s, stats, world.player.ship.fuel);
        model.dist = ST.util.round(dist, 1);
        model.days = ST.util.round(ST.routes.jumpDays(dist), 2);
        model.fuel = check ? check.fuel : null;
        model.check = check ? { ok: !!check.ok, lane: !!check.lane, reason: check.reason || null } : null;
        return model;
    }

    function checkLabel(model, here) {
        if (here) return 'startrader.map.here';
        const c = model.check;
        if (!c) return null;
        if (c.ok) return c.lane ? 'startrader.map.lane' : 'startrader.map.in_range';
        if (c.reason === 'fuel') return 'startrader.map.no_fuel';
        if (c.reason === 'range') return 'startrader.map.out_of_range';
        return null;
    }

    function namesOf(world, galaxy) {
        const key = world.seed + '|' + galaxy.g;
        let list = nameIndex.get(key);
        if (list) return list;
        list = [];
        galaxy.systems.forEach(function (sys, s) {
            list.push({ s: s, name: sys.name, lower: sys.name.toLowerCase(), dockId: null, dock: false });
            ST.galaxy.dockables(sys).forEach(function (dock) {
                list.push({ s: s, name: dock.name, lower: dock.name.toLowerCase(), dockId: dock.id, dock: true });
            });
        });
        if (nameIndex.size >= NAME_INDEX_MAX) nameIndex.delete(nameIndex.keys().next().value);
        nameIndex.set(key, list);
        return list;
    }

    function byName(a, b) {
        return a.lower < b.lower ? -1 : (a.lower > b.lower ? 1 : a.s - b.s);
    }

    function search(world, g, query) {
        const q = String(query === undefined || query === null ? '' : query).trim().toLowerCase();
        const galaxy = ST.galaxy.galaxy(world.seed, g);
        if (!q || !galaxy) return [];
        const all = namesOf(world, galaxy);
        const seen = new Set();
        const out = [];
        const push = function (e) {
            if (seen.has(e.s) || out.length >= MAX_RESULTS) return;
            seen.add(e.s);
            out.push({ s: e.s, name: e.name, dockId: e.dockId });
        };
        all.filter(function (e) { return !e.dock && e.lower.indexOf(q) === 0; }).sort(byName).forEach(push);
        all.filter(function (e) { return e.dock && e.lower.indexOf(q) === 0; }).sort(byName).forEach(push);
        return out;
    }


    // The default of the price layer: the most valuable good in the hold (quantity times base price, catalogue order breaks ties) on
    // the sell side; with an empty hold the first good on the buy side.
    function pricePick(world) {
        let best = null;
        let bestVal = 0;
        const list = ST.goods.LIST;
        for (let i = 0; i < list.length; i++) {
            const q = world && world.player ? ST.player.cargoQty(world, list[i].id) : 0;
            const v = q * (Number(list[i].base) || 0);
            if (q > 0 && v > bestVal) { best = list[i].id; bestVal = v; }
        }
        return best ? { commodity: best, side: 'sell' } : { commodity: list.length ? list[0].id : null, side: 'buy' };
    }

    ST.mapModel = {
        pricePick: pricePick, panel: panel, econHint: econHint, econLabel: econLabel, tooltip: tooltip, search: search, checkLabel: checkLabel, diploFor: diploFor, shipStats: shipStats,
        fieldOf: fieldOf, lairOf: lairOf, lairMarks: lairMarks, drill: drill
    };
})(typeof window !== 'undefined' ? window : globalThis);
