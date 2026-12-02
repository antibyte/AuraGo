/* StarTrader screens-map-model: pure models of the star map screen (system panel, tooltip, search). DOM-free. */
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
        pricePick: pricePick, panel: panel, econHint: econHint, econLabel: econLabel, tooltip: tooltip, search: search, checkLabel: checkLabel, diploFor: diploFor, shipStats: shipStats
    };
})(typeof window !== 'undefined' ? window : globalThis);
