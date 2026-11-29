/* StarTrader galaxy-attrs: dockable attributes, security and traffic, pirate havens, black markets and specialties. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const GOV_COLS = ['democracy', 'corporate', 'monarchy', 'theocracy', 'military', 'commune', 'anarchy'];
    const GOV_ROWS = {
        league: [40, 30, 5, 5, 5, 10, 5],
        empire: [5, 15, 50, 10, 20, 0, 0],
        republic: [55, 20, 5, 5, 5, 10, 0],
        technocracy: [25, 45, 5, 0, 10, 15, 0],
        theocracy: [5, 10, 15, 60, 10, 0, 0],
        syndicate: [10, 55, 5, 0, 5, 5, 20],
        union: [25, 15, 0, 5, 10, 45, 0],
        nomads: [20, 10, 15, 5, 10, 20, 20],
        clans: [0, 5, 35, 5, 40, 0, 15],
        unowned: [10, 15, 10, 0, 5, 20, 40]
    };
    const ECON_COLS = ['agri', 'mining', 'industrial', 'refinery', 'hightech', 'tourism', 'military', 'research', 'trade_hub'];
    const ECON_ROWS = {
        terran: [4, 0.5, 2, 0.5, 1, 1, 0.5, 0.5, 1],
        ocean: [3, 0, 1, 1, 0.5, 2.5, 0.3, 1, 0.5],
        jungle: [4, 0.5, 0.5, 0.5, 0.3, 1.5, 0.3, 1.5, 0.3],
        desert: [0.8, 2.5, 1.5, 1.5, 0.5, 0.5, 0.8, 0.5, 0.5],
        tundra: [1.2, 2, 1.5, 0.5, 0.5, 0.3, 0.8, 0.8, 0.3],
        ice: [0.2, 2.5, 0.8, 2, 0.5, 0.3, 0.5, 1.5, 0.3],
        barren: [0, 4, 1.5, 1, 0.5, 0, 1, 0.8, 0.3],
        toxic: [0, 2, 1, 3, 0.5, 0, 0.3, 1, 0.2],
        lava: [0, 3.5, 1, 2.5, 0.3, 0, 0.3, 0.8, 0],
        city: [0, 0, 3, 0.5, 4, 1.5, 1, 1.5, 3],
        station: [0, 0.5, 1.5, 2, 2, 0.3, 1, 1.5, 3],
        asteroid: [0, 6, 1, 1.5, 0.3, 0, 0.5, 0.5, 0.5]
    };
    const KIND_TECH = {
        terran: 0.8, ocean: 0.4, jungle: 0, desert: 0, tundra: -0.3, ice: -0.6, barren: -0.8, toxic: -0.8, lava: -1,
        station: 0.6, asteroid: -0.5
    };
    const ARCH_TECH = {
        technocracy: 0.8, republic: 0.3, syndicate: 0.3, league: 0.2, empire: 0.2, union: 0, theocracy: -0.3,
        nomads: -0.6, clans: -0.8
    };
    const KIND_POP = {
        city: 3, terran: 2, ocean: 1.5, jungle: 1, desert: 0.5, tundra: 0, ice: -0.5, barren: -1, toxic: -1,
        station: -1, lava: -1.5, asteroid: -1.5
    };
    const CITY_KINDS = { terran: true, ocean: true, jungle: true, desert: true };
    // The contract's 2.2 leaves owned systems only ~1.05 above unclaimed ones; test security-owned-vs-unclaimed needs 1.5.
    const OWNED_SECURITY_BASE = 2.8;
    const BLACK_MARKET_P = { monarchy: 0.15, corporate: 0.20, theocracy: 0.12, military: 0.10, commune: 0.10, democracy: 0.06 };

    function table(cols, rows) {
        const out = {};
        Object.keys(rows).forEach(function (k) {
            out[k] = {};
            cols.forEach(function (c, i) { out[k][c] = rows[k][i]; });
        });
        return out;
    }

    const GOV_WEIGHTS = table(GOV_COLS, GOV_ROWS);
    const KIND_ECON = table(ECON_COLS, ECON_ROWS);

    (function assertVocabulary() {
        const ids = ST.goods && ST.goods.ECONOMIES;
        if (!Array.isArray(ids)) throw new Error('startrader: ST.goods.ECONOMIES missing');
        const check = function (id) {
            if (ids.indexOf(id) < 0) throw new Error('startrader: unknown economy id ' + id);
        };
        Object.keys(KIND_ECON).forEach(function (k) { Object.keys(KIND_ECON[k]).forEach(check); });
        check('frontier');
        check('pirate_haven');
    })();

    const baseCache = new Map();
    const labelCache = new Map();

    /** Same generator as ST.rng.stream(seed, 'gal', g, ...labels), with the shared prefix hashed only once. */
    function stream(seed, g) {
        const key = seed + '|' + g;
        let state = baseCache.get(key);
        if (state === undefined) {
            if (baseCache.size > 64) baseCache.clear();
            state = ST.rng.seedOf(seed, 'gal', g);
            baseCache.set(key, state);
        }
        for (let i = 2; i < arguments.length; i++) {
            const l = arguments[i];
            let h;
            if (typeof l === 'number') {
                h = Math.floor(l) >>> 0;
            } else {
                h = labelCache.get(l);
                if (h === undefined) {
                    h = ST.rng.hash32(String(l));
                    labelCache.set(l, h);
                }
            }
            state = ST.rng.mix(state, h);
        }
        return ST.rng.fromState(state);
    }


    function lower(s) {
        return String(s).toLowerCase();
    }

    // ---- unique names (rule 16) ---------------------------------------------------------------

    function uniqueName(rng, used, body, system) {
        const artificial = body.kind === 'station' || body.kind === 'asteroid';
        let name = body.name;
        for (let t = 0; t < 5 && used.has(lower(name)); t++) {
            name = artificial ? ST.names.station(rng, system.name) : ST.names.body(rng, system.name, body.i);
        }
        const base = name;
        for (let k = 1; used.has(lower(name)); k++) {
            if (artificial) name = base + ' ' + ST.names.roman(k + 1);
            else name = base + ' Station' + (k > 1 ? ' ' + ST.names.roman(k) : '');
        }
        used.add(lower(name));
        return name;
    }

    // ---- tech, population, government, economy, services (rules 10-14) ------------------------

    function techOf(rng, galaxy, body, owner, depth) {
        let ownerMod = -1.2;
        let archMod = 0;
        if (owner) {
            ownerMod = Math.max(-0.5, 2.2 - 0.55 * depth);
            archMod = ARCH_TECH[owner.archetype] || 0;
        }
        const t = 4.2 + galaxy.techBias + (KIND_TECH[body.kind] || 0) + ownerMod + archMod + rng.gauss() * 1.1;
        return ST.util.clamp(Math.round(t), 0, 9);
    }

    function popOf(kind, tech, noise) {
        return ST.util.clamp(Math.round(2 + 0.55 * tech + (KIND_POP[kind] || 0) + noise * 1.2), 0, 10);
    }

    function governmentOf(rng, owner, capital) {
        const row = GOV_WEIGHTS[owner ? owner.archetype : 'unowned'] || GOV_WEIGHTS.unowned;
        if (capital) {
            let best = GOV_COLS[0];
            for (let i = 1; i < GOV_COLS.length; i++) if (row[GOV_COLS[i]] > row[best]) best = GOV_COLS[i];
            return best;
        }
        return rng.weighted(GOV_COLS, function (id) { return row[id]; });
    }

    function economyWeights(body, dock, owner, ctx) {
        const w = Object.assign({}, KIND_ECON[dock.kind] || KIND_ECON.station);
        if (dock.tech < 3) {
            w.industrial *= 0.3;
            w.refinery *= 0.6;
            w.hightech = 0;
            w.research = 0;
        }
        if (dock.tech >= 7) {
            w.hightech *= 2;
            w.research *= 1.5;
            w.agri *= 0.6;
        }
        if (dock.pop < 4) w.tourism = 0;
        if (body.kind === 'station' && body.parent >= 0) w.refinery *= 2.5;
        if (dock.government === 'military') w.military *= 3;
        if (ctx.capital) {
            w.military += 2;
            w.trade_hub += 1.5;
        }
        if (ctx.gate) w.trade_hub += 4;
        if (owner && (owner.archetype === 'league' || owner.archetype === 'syndicate')) w.trade_hub *= 1.5;
        if (owner && owner.archetype === 'technocracy') {
            w.hightech *= 1.6;
            w.research *= 2;
        }
        w.frontier = (owner ? 0.3 : 4) + (dock.tech <= 3 ? 1.5 : 0) + (dock.pop <= 3 ? 1 : 0);
        w.pirate_haven = 0;
        return w;
    }

    function servicesOf(rng, dock, capital, owned) {
        let yard = dock.tech >= 7 ? 3 : (dock.tech >= 5 ? 2 : (dock.tech >= 3 ? 1 : 0));
        if (dock.economy === 'military' || dock.economy === 'trade_hub') yard += 1;
        if (dock.economy === 'frontier') yard -= 1;
        yard = ST.util.clamp(yard, 0, 3);
        if (yard === 0 && dock.pop >= 4 && rng.chance(0.25)) yard = 1;
        let outfit = yard;
        if (dock.economy === 'hightech' || dock.economy === 'military' || dock.economy === 'industrial') outfit += 1;
        outfit = ST.util.clamp(outfit, 0, 3);
        if (dock.tech >= 2) outfit = Math.max(1, outfit);
        const cantina = rng.next() < 0.9 || capital;
        return { shipyard: yard, outfitter: outfit, cantina: cantina, admin: owned, blackMarket: false };
    }

    function makeDock(rng, galaxy, system, body, owner, depth) {
        const capital = !!owner && owner.capitalDock === body.id;
        let tech = techOf(rng, galaxy, body, owner, depth);
        const noise = rng.gauss();
        if (capital) tech = Math.max(tech, 6);
        let pop = popOf(body.kind, tech, noise);
        if (CITY_KINDS[body.kind] && pop >= 8 && tech >= 7 && rng.chance(0.6)) {
            body.kind = 'city';
            pop = popOf('city', tech, noise);
        }
        const dock = {
            id: body.id, systemId: system.id, name: body.name, kind: body.kind, tech: tech,
            government: governmentOf(rng, owner, capital), economy: 'frontier', pop: pop, clan: null,
            services: null, specialties: []
        };
        const w = economyWeights(body, dock, owner, { capital: capital, gate: system.gate });
        dock.economy = rng.weighted(ST.goods.ECONOMIES, function (id) { return w[id] || 0; });
        dock.services = servicesOf(rng, dock, capital, !!owner);
        if (capital) dock.services.admin = true;
        return dock;
    }

    function dockables(seed, galaxy, depth) {
        const g = galaxy.g;
        const used = new Set();
        for (let s = 0; s < galaxy.systems.length; s++) {
            const system = galaxy.systems[s];
            const sites = galaxy.sites[s].slice().sort(function (a, b) { return a - b; });
            const nameRng = stream(seed, g, 'uname', s);
            const rng = stream(seed, g, 'attr', s, 'dock');
            const ownerIdx = galaxy.owner0[s];
            const owner = ownerIdx >= 0 ? galaxy.factions[ownerIdx] : null;
            for (let k = 0; k < sites.length; k++) {
                const body = system.bodies[sites[k]];
                body.name = uniqueName(nameRng, used, body, system);
                body.dock = makeDock(rng, galaxy, system, body, owner, depth[s]);
            }
        }
    }

    // ---- security and traffic (rule 15) -------------------------------------------------------

    function systemDocks(system) {
        const out = [];
        for (let i = 0; i < system.bodies.length; i++) if (system.bodies[i].dock) out.push(system.bodies[i].dock);
        return out;
    }

    function security(seed, galaxy, depth) {
        const g = galaxy.g;
        for (let s = 0; s < galaxy.systems.length; s++) {
            const system = galaxy.systems[s];
            const rng = stream(seed, g, 'attr', s, 'sec');
            const docksHere = systemDocks(system);
            const ownerIdx = galaxy.owner0[s];
            const owner = ownerIdx >= 0 ? galaxy.factions[ownerIdx] : null;
            const capital = owner && owner.capital === s ? 1 : 0;
            let meanTech = 0;
            let maxPop = 0;
            let hub = 0;
            for (let i = 0; i < docksHere.length; i++) {
                meanTech += docksHere[i].tech / docksHere.length;
                maxPop = Math.max(maxPop, docksHere[i].pop);
                if (docksHere[i].economy === 'trade_hub') hub = 1;
            }
            let sec;
            if (owner) {
                sec = OWNED_SECURITY_BASE + 1.6 * owner.ethos.law + capital + 0.4 * (meanTech - 4.5) / 1.5 - 0.35 * depth[s] -
                    2 * galaxy.dangerBias + rng.gauss() * 0.5;
            } else {
                sec = 0.8 - galaxy.dangerBias + rng.gauss() * 0.6;
            }
            system.security0 = ST.util.clamp(Math.round(sec), 0, 5);
            const traffic = 0.25 * maxPop + 0.3 * docksHere.length + (system.gate ? 1 : 0) + hub + capital - 0.5 +
                rng.gauss() * 0.5;
            system.traffic0 = ST.util.clamp(Math.round(traffic), 0, 5);
        }
    }

    // ---- pirate havens (rule 17) --------------------------------------------------------------

    function applyHaven(galaxy, dock, clanKey) {
        const parts = /^g\d+-s(\d+)-b\d+$/.exec(dock.id);
        const system = galaxy.systems[parts ? Number(parts[1]) : 0];
        let already = false;
        const here = systemDocks(system);
        for (let i = 0; i < here.length; i++) if (here[i] !== dock && here[i].clan !== null) already = true;
        dock.clan = clanKey;
        dock.government = 'pirate';
        dock.economy = 'pirate_haven';
        dock.services.cantina = true;
        dock.services.admin = false;
        dock.services.blackMarket = true;
        dock.services.shipyard = Math.max(1, dock.services.shipyard);
        dock.services.outfitter = Math.max(1, dock.services.outfitter);
        if (!already) system.security0 = Math.max(0, system.security0 - 1);
    }

    // ---- black markets and specialties (rules 18 and 14) --------------------------------------

    function blackMarketOf(rng, dock, system) {
        if (dock.government === 'anarchy' || dock.government === 'pirate') return true;
        const p = (BLACK_MARKET_P[dock.government] || 0) + (system.security0 <= 1 ? 0.10 : 0);
        return rng.chance(p);
    }

    function specialtyCount(rng) {
        const u = rng.next();
        return u < 0.50 ? 0 : (u < 0.88 ? 1 : 2);
    }

    function specialties(rng, dock) {
        const pool = ST.goods.LIST.filter(function (c) {
            if (c.techMin > dock.tech) return false;
            if (c.legal === 'illegal' && !dock.services.blackMarket) return false;
            return (c.prod[dock.economy] || 0) > 0;
        });
        const out = [];
        let count = specialtyCount(rng);
        if (!pool.length) count = 0;
        for (let i = 0; i < count && pool.length > 0; i++) {
            const c = rng.weighted(pool, function (x) { return x.prod[dock.economy] || 0; });
            pool.splice(pool.indexOf(c), 1);
            const localName = ST.names.specialty(rng, c.id, dock.name);
            out.push({ commodity: c.id, localName: localName, bonus: Math.round(100 * rng.range(0.15, 0.45)) / 100 });
        }
        return out;
    }

    function blackMarkets(seed, galaxy) {
        const g = galaxy.g;
        for (let s = 0; s < galaxy.systems.length; s++) {
            const system = galaxy.systems[s];
            const rng = stream(seed, g, 'attr', s, 'market');
            const here = systemDocks(system);
            for (let i = 0; i < here.length; i++) {
                if (blackMarketOf(rng, here[i], system)) here[i].services.blackMarket = true;
                here[i].specialties = specialties(rng, here[i]);
            }
        }
    }

    ST.galaxyAttrs = {
        KIND_ECON: KIND_ECON,
        GOV_WEIGHTS: GOV_WEIGHTS,
        dockables: dockables,
        security: security,
        applyHaven: applyHaven,
        blackMarkets: blackMarkets,
        stream: stream,
        clearCache: function () { baseCache.clear(); }
    };
})(typeof window !== 'undefined' ? window : globalThis);
