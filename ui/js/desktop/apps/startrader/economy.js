/* StarTrader economy: market model (equilibrium stock, lazy relaxation, prices, tax), market rows, snapshots and pruning. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const K = deepFreeze({
        VALUE_REF: 150, MARKET_SCALE: 5, VALUE_EXP: 0.8, VF_MIN: 0.05, VF_MAX: 4.5,
        TAX: { democracy: 0.03, corporate: 0.02, monarchy: 0.05, theocracy: 0.04, military: 0.04, commune: 0.01, anarchy: 0, pirate: 0 },
        TAX_CAP: 0.12, SPREAD_MIN: 0.02, HAGGLE_FLOOR: 0.005, SPREAD_MAX: 0.18, BACK_ROOM: 0.04, QTY_MAX: 999,
        STALE_DAYS: 20, KNOWN_PER_GALAXY: 40, KNOWN_GALAXIES: 4, MARKET_TTL: 60, MARKETS_SOFT: 80, MARKETS_HARD: 120,
        MERCHANTS_CAP: 80, NOISE_DAYS: 7, NOISE_AMP: 0.3, SPECIALTY_MUL: 1.5, SPECIALTY_PRICE: 0.85, HOT_FRONT: 0.6,
        HOT_BACK: 0.9, TASTE_UP: 1.05, TASTE_DOWN: 0.95, RMAX: 3, RMAX_UNSTOCKED: 1.5, SATURATION_MUL: 3, SATURATION_ADD: 20,
        MEMO_MAX: 4096, FLOW_RANGE: 200, FLOW_DOCKS: 16, FLOW_DAYS: 3, FLOW_PAIRS: 2, FLOW_SRC_LEVEL: 0.85, FLOW_DST_LEVEL: 1.25, FLOW_MIN_STOCK: 6
    });

    const ROUGH = { anarchy: 1, pirate: 1 };
    const noise = new Map();
    const diploViews = new Map();
    const govCache = new Map();
    let memo = new Map();
    let memoDay = null;
    let memoSeed = null;

    function clamp(v, lo, hi) { return ST.util.clamp(v, lo, hi); }

    // ---- world access (read only) -------------------------------------------------------------

    // The stored state of a galaxy, or a cached epoch-0 view when the world has none. Never mutates the world.
    function diploOf(world, g) {
        if (world.diplo && world.diplo[g]) return world.diplo[g];
        const key = world.seed + '|' + g;
        let st = diploViews.get(key);
        if (!st) {
            st = ST.diplomacy.init(world.seed, g);
            if (diploViews.size >= 8) diploViews.delete(diploViews.keys().next().value);
            diploViews.set(key, st);
        }
        return st;
    }

    function governmentOf(seed, systemId) {
        const key = seed + '|' + systemId;
        let gov = govCache.get(key);
        if (gov) return gov;
        const p = ST.galaxy.parseId(systemId);
        const sys = ST.galaxy.system(seed, p.g, p.s);
        let best = null;
        for (let i = 0; i < sys.bodies.length; i++) {
            const d = sys.bodies[i].dock;
            if (d && (!best || d.pop > best.pop)) best = d;
        }
        gov = best ? best.government : 'anarchy';
        if (govCache.size > 2048) govCache.clear();
        govCache.set(key, gov);
        return gov;
    }

    // Owner (major faction key or null) and government that decide the legality of a whole system.
    function jurisdiction(world, systemId) {
        if (ST.law && typeof ST.law.jurisdiction === 'function') {
            const j = ST.law.jurisdiction(world, systemId);
            if (j) return { owner: j.factionKey || null, government: j.government };
        }
        const p = ST.galaxy.parseId(systemId);
        return {
            owner: ST.diplomacy.ownerKey(world.seed, diploOf(world, p.g), p.s),
            government: governmentOf(world.seed, systemId)
        };
    }

    // What the player may not trade here: the law table minus the restricted goods a permit covers.
    function contrabandTable(world, owner, gov) {
        if (!ST.law) return {};
        const fn = typeof ST.law.forbidden === 'function' ? ST.law.forbidden : ST.law.contraband;
        return typeof fn === 'function' ? fn(world, owner || null, gov) || {} : {};
    }

    // The player-independent law table (no permit).
    function lawTableOf(world, owner, gov) {
        if (!ST.law || typeof ST.law.contraband !== 'function') return {};
        return ST.law.contraband(world, owner || null, gov) || {};
    }

    function legalState(world, fk, gov, cid) {
        const c = ST.goods.get(cid);
        if (!c) return 'legal';
        return contrabandTable(world, fk, gov)[cid] || c.legal;
    }

    // Where a good of the given legal state trades at a dock (rule 11). gov is the government of the
    // jurisdiction (the whole system shares one legality); it defaults to the dock's own government.
    // forbidden: the restricted good is contraband for the player here (law.forbidden); otherwise it sells at the front.
    function roomOf(state, dock, forbidden, govArg) {
        const gov = govArg || dock.government;
        let room;
        if (state === 'legal') room = 'front';
        else if (state === 'restricted') room = (ROUGH[gov] || !forbidden) ? 'front' : 'back';
        else if (state === 'illegal') room = ROUGH[gov] ? 'front' : 'back';
        else room = 'back';
        if (room === 'back' && !(dock.services && dock.services.blackMarket)) room = 'none';
        return room;
    }

    function ownerIndex(fk) {
        const m = typeof fk === 'string' ? /^g\d+-f(\d+)$/.exec(fk) : null;
        return m ? Number(m[1]) : -1;
    }

    function normalise(world, dockArg) {
        return typeof dockArg === 'string' ? ST.galaxy.dock(world.seed, dockArg) : dockArg;
    }

    // ---- per-dock context and per-good state --------------------------------------------------

    function taxOf(dock, repOwner, st, owner, world) {
        if (!owner) return 0;
        let tax = K.TAX[dock.government] || 0;
        if (repOwner <= -20) tax += 0.05;
        const idx = ownerIndex(owner);
        if (idx >= 0) {
            const g = Number(/^g(\d+)/.exec(owner)[1]);
            const enemies = ST.diplomacy.enemiesOf(st, idx);
            for (let i = 0; i < enemies.length; i++) {
                if (ST.player.rep(world, 'g' + g + '-f' + enemies[i]) >= 40) { tax += 0.03; break; }
            }
        }
        return Math.min(K.TAX_CAP, tax);
    }

    // The share of spread and tax that a broker saves, 0..0.8. Only the crew grants it (ship.mods), so a ship without one costs no lookup.
    function feeCutOf(world) {
        const ship = world.player ? world.player.ship : null;
        return ship && ship.mods ? ST.ships.stats(ship).feeCut : 0;
    }

    function effectsOf(world, dock) {
        if (ST.events && typeof ST.events.effects === 'function') return ST.events.effects(world, dock);
        return { factor: {}, kind: {} };
    }

    function ctxOf(world, dockArg) {
        const dock = normalise(world, dockArg);
        if (!dock) return null;
        const seed = world.seed;
        const p = ST.galaxy.parseId(dock.systemId);
        const jur = jurisdiction(world, dock.systemId);
        const st = diploOf(world, p.g);
        const repOwner = ST.player.rep(world, jur.owner);
        const merch = ST.npc.merchant(seed, dock);
        const entry = world.markets && world.markets[dock.id] ? world.markets[dock.id] : null;
        const mer = world.merchants && world.merchants[dock.id] ? world.merchants[dock.id] : null;
        const mood = ST.npc.mood(world, dock.id);
        const info = ST.species.TEMPER_INFO[merch.temper];
        const P = clamp(dock.pop, 0, 10);
        const cut = feeCutOf(world);
        return {
            world: world, seed: seed, day: world.day, dock: dock, dockId: dock.id, systemId: dock.systemId, g: p.g, s: p.s,
            st: st, owner: jur.owner, jgov: jur.government, repOwner: repOwner, entry: entry, merch: merch, mood: mood,
            haggled: mer && mer.haggled && (mer.haggledDay === undefined || mer.haggledDay === Math.floor(world.day)) ? mer.haggled : {}, table: contrabandTable(world, jur.owner, jur.government),
            lawTable: lawTableOf(world, jur.owner, jur.government),
            fx: effectsOf(world, dock), P: P, T: dock.tech, e: dock.economy, size: (20 + 16 * P) * K.MARKET_SCALE,
            tax: taxOf(dock, repOwner, st, jur.owner, world) * (1 - cut), feeCut: cut, backRoom: !!(dock.services && dock.services.blackMarket),
            spreadRaw: info.spread - 0.015 * mood - 0.0002 * repOwner
        };
    }

    function specialtyOf(dock, cid) {
        for (let i = 0; i < dock.specialties.length; i++) if (dock.specialties[i].commodity === cid) return dock.specialties[i];
        return null;
    }

    // Everything about one commodity at one dock that does not change with the stock level.
    function goodState(ctx, c, stateOverride) {
        const dock = ctx.dock;
        const prodW = c.prod[ctx.e] || 0;
        const consW = c.cons[ctx.e] || 0;
        const techOk = ctx.T >= c.techMin ? 1 : 0;
        const state = stateOverride || ctx.table[c.id] || c.legal;
        const forb = state === 'restricted' && (stateOverride ? ctx.lawTable : ctx.table)[c.id] === 'restricted';
        const room = roomOf(state, dock, forb, ctx.jgov);
        const spec = specialtyOf(dock, c.id);
        const vf = clamp(Math.pow(K.VALUE_REF / c.base, K.VALUE_EXP), K.VF_MIN, K.VF_MAX);
        const stocked = ctx.T >= c.techMin - 3 && room !== 'none';
        const share = 0.35 + 0.55 * prodW * techOk + 0.10 * consW;
        const S0 = stocked ? Math.max(3, Math.round(ctx.size * share * (spec ? K.SPECIALTY_MUL : 1) * vf)) : 0;
        const Sv = Math.max(3, Math.round(0.15 * ctx.size * vf));
        const E = clamp((1 + 0.133 * consW) / (1 + 0.18 * prodW * techOk), 0.6, 1.45);
        const techF = (c.cat === 'manufactured' || c.cat === 'hightech') ? clamp(1 + 0.05 * (c.techMin - ctx.T), 0.8, 1.35) : 1;
        const specF = spec ? K.SPECIALTY_PRICE : 1;
        const event = ctx.fx && ctx.fx.factor && ctx.fx.factor[c.id] ? ctx.fx.factor[c.id] : 1;
        const ev = event * (ctx.world && ST.janus ? ST.janus.reserve(ctx.world, ctx.dockId, c.id) : 1);
        return {
            c: c, prodW: prodW, consW: consW, techOk: techOk, state: state, room: room, spec: spec, S0: S0, Sv: Sv,
            S: S0 > 0 ? S0 : Sv, E: E, el: 0.35 + 0.5 * c.vol, coef: c.base * E * techF * specF,
            rmax: S0 > 0 ? K.RMAX : K.RMAX_UNSTOCKED, ev: ev, noDemand: S0 === 0 && consW === 0,
            canBuy: room !== 'none' && S0 > 0, kc: 0.10 + 0.15 * c.vol
        };
    }

    // Mid price at stock sigma (a float); ev is the event factor.
    function midAt(gs, sigma, ev) {
        const r = clamp(gs.S / Math.max(sigma, 0.5), 1 / 3, gs.rmax);
        return clamp(gs.coef * Math.pow(r, gs.el) * ev, 0.25 * gs.c.base, 4 * gs.c.base);
    }

    function noiseKnot(seed, dockId, cid, k) {
        const key = seed + '|' + dockId + '|' + cid + '|' + k;
        let v = noise.get(key);
        if (v === undefined) {
            v = 2 * ST.rng.stream(seed, 'mkt', dockId, cid, k).next() - 1;
            if (noise.size > 30000) noise.clear();
            noise.set(key, v);
        }
        return v;
    }

    function noiseAt(seed, dockId, cid, day) {
        const k = Math.floor(day / K.NOISE_DAYS);
        const f = day / K.NOISE_DAYS - k;
        return ST.util.lerp(noiseKnot(seed, dockId, cid, k), noiseKnot(seed, dockId, cid, k + 1), ST.util.smooth(f));
    }

    function untouchedStock(ctx, gs) {
        if (gs.S0 <= 0) return 0;
        const evStock = clamp(Math.pow(gs.ev, -0.5), 0.4, 2);
        const n = noiseAt(ctx.seed, ctx.dockId, gs.c.id, ctx.day);
        return Math.max(0, gs.S0 * evStock * (1 + K.NOISE_AMP * gs.c.vol * n));
    }

    // Current stock of one good: the untouched curve, or the lazily relaxed stored value.
    function stockNow(ctx, gs) {
        const target = untouchedStock(ctx, gs);
        const e = ctx.entry;
        if (!e || !e.stock || typeof e.stock[gs.c.id] !== 'number') return target;
        const n = Math.max(0, Math.floor(ctx.day) - Math.floor(e.day));
        return Math.max(0, target + (e.stock[gs.c.id] - target) * Math.pow(1 - gs.kc, n));
    }

    function spreadFor(ctx, gs) {
        const h = ctx.haggled[gs.c.id];
        const base = clamp(ctx.spreadRaw + (gs.room === 'back' ? K.BACK_ROOM : 0), K.SPREAD_MIN, K.SPREAD_MAX);
        // the haggle moves the clamped base, so it still counts at a dock whose spread sits at the minimum
        if (h === 1) return brokered(ctx, Math.max(K.HAGGLE_FLOOR, base - 0.02));
        if (h === -1) return brokered(ctx, Math.min(K.SPREAD_MAX, base + 0.03));
        return brokered(ctx, base);
    }

    // A broker works on the final spread: the raw one mostly sits below the minimum, where a cut would change nothing.
    function brokered(ctx, spread) {
        return Math.max(K.HAGGLE_FLOOR, spread * (1 - ctx.feeCut));
    }

    function tasteOf(ctx, cid) {
        const t = ctx.merch.tastes;
        return t.likes.indexOf(cid) >= 0 ? 1 : t.dislikes.indexOf(cid) >= 0 ? -1 : 0;
    }

    function tasteF(ctx, cid) {
        const t = tasteOf(ctx, cid);
        return t > 0 ? K.TASTE_UP : t < 0 ? K.TASTE_DOWN : 1;
    }

    // Price the player receives for one unit sold at stock sigma; f = hot, spec and other multipliers.
    function sellUnit(ctx, gs, sigma, sp, f) {
        return Math.max(1, Math.floor(midAt(gs, sigma + 1, gs.ev) * (1 - sp) * tasteF(ctx, gs.c.id) * f));
    }

    // Price the player pays for the unit taken at stock sigma (stock before the unit).
    function buyUnit(ctx, gs, sigma, sp, tax = ctx.tax) {
        const floor = sellUnit(ctx, gs, sigma - 1, sp, 1) + 1;
        return Math.max(floor, Math.ceil(midAt(gs, sigma - 1, gs.ev) * (1 + sp) * (1 + tax)));
    }

    function hotFactor(ctx, gs) {
        return gs.room === 'back' || ROUGH[ctx.jgov] ? K.HOT_BACK : K.HOT_FRONT;
    }

    function rowOf(ctx, gs, held) {
        const world = ctx.world;
        const cid = gs.c.id;
        const stock = stockNow(ctx, gs);
        const sp = spreadFor(ctx, gs);
        const mid = midAt(gs, stock, gs.ev);
        const level = mid / midAt(gs, gs.S, 1);
        const canSell = gs.room !== 'none' && !gs.noDemand;
        let reason = null;
        if (gs.room === 'none') reason = gs.state === 'embargo' ? 'embargo' : 'illegal';
        else if (!gs.canBuy) reason = 'tech';
        else if (!canSell) reason = 'no_demand';
        const h = ctx.haggled[cid];
        const entry = world.player.cargo[cid];
        return {
            id: cid, stock: stock, s0: gs.S0, mid: mid, buy: buyUnit(ctx, gs, stock, sp), sell: sellUnit(ctx, gs, stock, sp, 1),
            trend: level > 1.08 ? 1 : level < 0.92 ? -1 : 0, level: level, legal: gs.state, room: gs.room,
            canBuy: gs.canBuy, canSell: canSell, available: gs.canBuy && stock >= 1, reason: reason,
            held: held === undefined ? ST.player.cargoQty(world, cid) : held,
            avgCost: entry && entry.qty > 0 ? Math.round(entry.cost / entry.qty) : 0,
            event: ctx.fx && ctx.fx.kind ? (ctx.fx.kind[cid] || null) : null,
            specialty: gs.spec ? { commodity: gs.spec.commodity, localName: gs.spec.localName, bonus: gs.spec.bonus } : null,
            haggled: h === undefined ? null : h, liked: tasteOf(ctx, cid)
        };
    }

    // A port whose owner faction is at war pays more for fuel.
    function ownerAtWar(world, owner) {
        const idx = ownerIndex(owner);
        if (idx < 0) return false;
        const g = Number(/^g(\d+)/.exec(owner)[1]);
        return ST.diplomacy.enemiesOf(diploOf(world, g), idx).length > 0;
    }

    function fuelOf(ctx) {
        const c = ST.goods.get('fuel_gas');
        const gs = goodState(ctx, c);
        let price = clamp(Math.round(0.2 * midAt(gs, stockNow(ctx, gs), gs.ev)), 2, 60);
        if (ROUGH[ctx.dock.government]) price *= 1.25;
        if (ctx.T >= 5) price *= 0.9;
        if (ctx.owner && ownerAtWar(ctx.world, ctx.owner)) price *= 1.2;
        return Math.max(2, Math.round(price));
    }

    function market(world, dockArg) {
        const ctx = ctxOf(world, dockArg);
        if (!ctx) return null;
        const rows = [];
        const goods = {};
        const order = [];
        const list = ST.goods.LIST;
        for (let i = 0; i < list.length; i++) {
            const row = rowOf(ctx, goodState(ctx, list[i]));
            rows.push(row);
            goods[row.id] = row;
            order.push(row.id);
        }
        return {
            dockId: ctx.dockId, systemId: ctx.systemId, day: world.day, owner: ctx.owner, government: ctx.dock.government,
            tax: ctx.tax, spread: brokered(ctx, clamp(ctx.spreadRaw, K.SPREAD_MIN, K.SPREAD_MAX)), backRoom: ctx.backRoom,
            fuel: fuelOf(ctx), rows: rows, goods: goods, order: order
        };
    }

    function fuelPrice(world, dockArg) {
        const ctx = ctxOf(world, dockArg);
        return ctx ? fuelOf(ctx) : 0;
    }

    // Static equilibrium stock S0 per commodity (no world: the catalogue legal state decides tradeability).
    function equilibrium(seed, dockArg) {
        const dock = typeof dockArg === 'string' ? ST.galaxy.dock(seed, dockArg) : dockArg;
        if (!dock) return {};
        const P = clamp(dock.pop, 0, 10);
        const stub = { seed: seed, diplo: null };
        const pg = ST.galaxy.parseId(dock.systemId);
        const gov = governmentOf(seed, dock.systemId);
        const owner = ST.diplomacy.ownerKey(seed, diploOf(stub, pg.g), pg.s);
        const ctx = {
            dock: dock, e: dock.economy, T: dock.tech, size: (20 + 16 * P) * K.MARKET_SCALE, repOwner: 0, table: {}, fx: null, jgov: gov,
            lawTable: lawTableOf(stub, owner, gov)
        };
        const out = {};
        ST.goods.LIST.forEach(function (c) { out[c.id] = goodState(ctx, c, c.legal).S0; });
        return out;
    }

    function priceLevel(world, dockArg, cid) {
        const c = ST.goods.get(cid);
        const dock = normalise(world, dockArg);
        if (!c || !dock) return null;
        if (memoDay !== world.day || memoSeed !== world.seed) {
            memo = new Map();
            memoDay = world.day;
            memoSeed = world.seed;
        }
        const e = world.markets && world.markets[dock.id];
        const reserve = ST.janus ? ST.janus.reserve(world, dock.id, cid) : 1;
        const key = dock.id + '|' + cid + '|' + reserve + '|' + (e ? e.day + ':' + e.stock[cid] : '-') + '|' + (world.diplo && world.diplo[ST.galaxy.parseId(dock.systemId).g] ? world.diplo[ST.galaxy.parseId(dock.systemId).g].epoch : 0);
        const hit = memo.get(key);
        if (hit) return { mid: hit.mid, level: hit.level };
        const ctx = ctxOf(world, dock);
        const gs = goodState(ctx, c);
        const mid = midAt(gs, stockNow(ctx, gs), gs.ev);
        const out = { mid: mid, level: mid / midAt(gs, gs.S, 1) };
        if (memo.size >= K.MEMO_MAX) memo.clear();
        memo.set(key, out);
        return { mid: out.mid, level: out.level };
    }

    // ---- snapshots (rule 14, 15) --------------------------------------------------------------

    function ensureKnown(world, g) {
        if (!world.known) world.known = {};
        if (!world.known[g]) world.known[g] = { visited: [], prices: {} };
        return world.known[g];
    }

    function maxDay(k) {
        let m = -1;
        Object.keys(k.prices).forEach(function (d) { if (k.prices[d].day > m) m = k.prices[d].day; });
        return m;
    }

    function remember(world, dockArg) {
        const dock = normalise(world, dockArg);
        const m = dock ? market(world, dock) : null;
        if (!m) return;
        const g = ST.galaxy.parseId(dock.systemId).g;
        const known = ensureKnown(world, g);
        const buy = {};
        const sell = {};
        m.rows.forEach(function (r) {
            if (r.available) buy[r.id] = r.buy;
            if (r.canSell) sell[r.id] = r.sell;
        });
        known.prices[dock.id] = { day: world.day, buy: buy, sell: sell };
        const ids = Object.keys(known.prices);
        if (ids.length > K.KNOWN_PER_GALAXY) {
            ids.sort(function (a, b) { return known.prices[a].day - known.prices[b].day || (a < b ? -1 : 1); });
            for (let i = 0; i < ids.length - K.KNOWN_PER_GALAXY; i++) delete known.prices[ids[i]];
        }
        const withPrices = Object.keys(world.known).filter(function (key) { return Object.keys(world.known[key].prices).length > 0; });
        if (withPrices.length > K.KNOWN_GALAXIES) {
            withPrices.sort(function (a, b) {
                if (Number(a) === g) return -1;
                if (Number(b) === g) return 1;
                return maxDay(world.known[b]) - maxDay(world.known[a]);
            });
            withPrices.slice(K.KNOWN_GALAXIES).forEach(function (key) { world.known[key].prices = {}; });
        }
    }

    function bestKnown(world, cid, side) {
        const k = world.known && world.known[world.loc.g];
        if (!k) return [];
        const gal = ST.galaxy.galaxy(world.seed, world.loc.g);
        const out = [];
        Object.keys(k.prices).forEach(function (dockId) {
            const e = k.prices[dockId];
            const price = (side === 'sell' ? e.sell : e.buy)[cid];
            if (typeof price !== 'number') return;
            const s = ST.galaxy.parseId(dockId).s;
            const age = world.day - e.day;
            out.push({
                dockId: dockId, s: s, price: price, day: e.day, age: age, stale: age > K.STALE_DAYS,
                distance: ST.routes.distance(gal, world.loc.s, s)
            });
        });
        out.sort(function (a, b) {
            const d = side === 'sell' ? b.price - a.price : a.price - b.price;
            return d || b.day - a.day || (a.dockId < b.dockId ? -1 : 1);
        });
        return out.slice(0, 5);
    }

    // ---- pruning (rule 10) --------------------------------------------------------------------

    function converged(world, dockId) {
        const ctx = ctxOf(world, dockId);
        if (!ctx) return true;
        const list = ST.goods.LIST;
        for (let i = 0; i < list.length; i++) {
            const gs = goodState(ctx, list[i]);
            // dropping the entry snaps the price back to the untouched curve: one unit of stock is one price step, which is
            // large in a shallow market (about 25% at stock 3), so the tolerance grows with the depth: 0.25 unit up to 0.75
            const u = untouchedStock(ctx, gs);
            const tol = Math.min(0.75, Math.max(0.25, 0.05 * u));
            if (Math.abs(stockNow(ctx, gs) - u) > tol) return false;
        }
        return true;
    }

    function dropOldest(map, count, minAge, now) {
        const ids = Object.keys(map).sort(function (a, b) { return map[a].day - map[b].day || (a < b ? -1 : 1); });
        let dropped = 0;
        for (let i = 0; i < ids.length && dropped < count; i++) {
            if (now - map[ids[i]].day < minAge) break;
            delete map[ids[i]];
            dropped++;
        }
    }

    function pruneMarkets(world, now) {
        const markets = world.markets || {};
        Object.keys(markets).forEach(function (id) {
            if (now - markets[id].day > K.MARKET_TTL || converged(world, id)) delete markets[id];
        });
        let n = Object.keys(markets).length;
        if (n > K.MARKETS_SOFT) dropOldest(markets, n - K.MARKETS_SOFT, 20, now);
        n = Object.keys(markets).length;
        if (n > K.MARKETS_HARD) dropOldest(markets, n - K.MARKETS_HARD, -Infinity, now);
    }

    function pruneMerchants(world, now) {
        const mer = world.merchants || {};
        Object.keys(mer).forEach(function (id) {
            const e = mer[id];
            if (Math.floor(now) <= Math.floor(e.day)) return;
            if (e.haggled && Object.keys(e.haggled).length > 0) return;
            if (Math.abs(ST.npc.mood(world, id) - ST.npc.mood0(world, id)) < 0.02) delete mer[id];
        });
        const n = Object.keys(mer).length;
        if (n > K.MERCHANTS_CAP) dropOldest(mer, n - K.MERCHANTS_CAP, -Infinity, now);
    }

    // ---- NPC freight (rule C5) ----------------------------------------------------------------

    // Docks of the current system and the systems within FLOW_RANGE of it, nearest system first, docks by id inside a system (at most FLOW_DOCKS).
    function flowDocks(world) {
        const gal = ST.galaxy.galaxy(world.seed, world.loc.g);
        if (!gal || !gal.systems[world.loc.s]) return [];
        const list = [world.loc.s].concat(ST.galaxy.systemsNear(gal, world.loc.s, K.FLOW_RANGE));
        const docks = [];
        // the current system first, then the others as systemsNear orders them (by distance, ties by id): the cap cuts the far docks, not the near ones
        list.forEach(function (s) {
            ST.galaxy.dockables(gal.systems[s]).slice().sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }).forEach(function (d) { docks.push(d); });
        });
        return docks.slice(0, K.FLOW_DOCKS);
    }

    // A public order book, sampled on the same curves used for actual unmarked lots.
    // Neighbouring ports in this system broadcast live bids. Other systems stay
    // under the normal price-memory rules. No hidden or illegal volume is advertised.
    function depth(world, dock, cid, amount) {
        const c = ST.goods.get(cid);
        const here = c && ctxOf(world, dock);
        if (!here) return null;
        const gs = goodState(here, c);
        const sp = spreadFor(here, gs);
        const stock = stockNow(here, gs);
        const qty = clamp(Math.floor(amount) || 1, 1, K.QTY_MAX);
        const capacity = Math.max(0, Math.floor(K.SATURATION_MUL * gs.S + K.SATURATION_ADD - stock));
        const count = Math.max(10, qty, ST.ships.stats(world.player.ship).cargo);
        const points = [];
        for (let i = 0; i <= 20; i++) {
            const n = Math.round((count - 1) * i / 20) + 1;
            points.push({
                n: n,
                ask: gs.canBuy && n <= stock ? buyUnit(here, gs, stock - n + 1, sp) : null,
                bid: gs.room !== 'none' && !gs.noDemand && n <= capacity ? sellUnit(here, gs, stock + n - 1, sp, 1) : null
            });
        }
        let best = null;
        if (gs.room === 'front' && gs.canBuy && qty <= stock) {
            let cost = 0;
            for (let i = 0; i < qty; i++) cost += buyUnit(here, gs, stock - i, sp);
            const system = ST.galaxy.system(world.seed, here.g, here.s);
            ST.galaxy.dockables(system).forEach(function (other) {
                if (other.id === here.dockId) return;
                const dst = ctxOf(world, other);
                const g = goodState(dst, c);
                if (g.room !== 'front' || g.noDemand) return;
                const supply = stockNow(dst, g);
                if (supply + qty > K.SATURATION_MUL * g.S + K.SATURATION_ADD) return;
                const spread = spreadFor(dst, g);
                let revenue = 0;
                for (let i = 0; i < qty; i++) revenue += sellUnit(dst, g, supply + i, spread, 1);
                if (!best || revenue > best.revenue) best = { name: other.name, dock: other.id, revenue: revenue, margin: revenue - cost };
            });
        }
        return { points: points, count: count, best: best, tax: here.tax, spread: sp };
    }

    // Independent carriers have no player standing, private discounts or favourite goods.
    // Charge handling at both ends, insurance on insecure lanes and fuel by distance.
    function carrier(ctx) {
        const security = ST.diplomacy.security(ctx.seed, ctx.st, ctx.s);
        return {
            spread: clamp(ST.species.TEMPER_INFO[ctx.merch.temper].spread, K.SPREAD_MIN, K.SPREAD_MAX),
            tax: ctx.owner ? K.TAX[ctx.dock.government] || 0 : 0,
            risk: (5 - clamp(security, 0, 5)) * .0075
        };
    }

    // Marginal contribution of unit n in the hold, after the first n-1 trades.
    function freightMargin(a, b, src, dst, distance, n) {
        const ask = midAt(a.gs, a.stock - n, a.gs.ev) * (1 + src.spread) * (1 + src.tax);
        const bid = midAt(b.gs, b.stock + n, b.gs.ev) * (1 - dst.spread);
        const overhead = ask * (.018 + src.risk + dst.risk) + .008 * distance;
        return bid - ask - overhead;
    }

    function cargoLimit(p, cap) {
        const a = p.src.goods[p.cid], b = p.dst.goods[p.cid];
        let lo = 0, hi = Math.min(cap, a.stock, Math.floor(K.SATURATION_MUL * b.gs.S + K.SATURATION_ADD - b.stock));
        // The buy curve rises and the sell curve falls. Stop at the last profitable unit.
        while (lo < hi) {
            const n = Math.ceil((lo + hi) / 2);
            if (freightMargin(a, b, p.src.carrier, p.dst.carrier, p.distance, n) > 0) lo = n;
            else hi = n - 1;
        }
        return lo;
    }

    // Local freight: per day (up to 3 days at once) at most two transfers of a good from a cheap, well stocked dock to a dear one
    // within 200 units. Both markets are written in the trade snapshot format and then moved by qty. Uses its own rng stream.
    function flow(world, fromDay, toDay) {
        if (!(Math.floor(toDay) > Math.floor(fromDay))) return [];
        const days = Math.min(K.FLOW_DAYS, Math.floor(toDay) - Math.floor(fromDay));
        const states = [];
        flowDocks(world).forEach(function (dock) {
            const ctx = ctxOf(world, dock);
            if (!ctx) return;
            const goods = {};
            ST.goods.LIST.forEach(function (c) {
                const gs = goodState(ctx, c);
                const stock = stockNow(ctx, gs);
                goods[c.id] = { gs: gs, stock: Math.round(stock), level: midAt(gs, stock, gs.ev) / midAt(gs, gs.S, 1) };
            });
            states.push({ dock: dock, s: ctx.s, goods: goods, carrier: carrier(ctx) });
        });
        const pairs = [];
        const galaxy = ST.galaxy.galaxy(world.seed, world.loc.g);
        states.forEach(function (src) {
            states.forEach(function (dst) {
                if (src === dst) return;
                ST.goods.LIST.forEach(function (c) {
                    const a = src.goods[c.id];
                    const b = dst.goods[c.id];
                    if (a.level > K.FLOW_SRC_LEVEL || a.stock < K.FLOW_MIN_STOCK || !a.gs.canBuy || a.gs.room !== 'front') return;
                    if (b.level < K.FLOW_DST_LEVEL || b.gs.room !== 'front' || b.gs.noDemand) return;
                    const distance = ST.routes.distance(galaxy, src.s, dst.s);
                    const margin = freightMargin(a, b, src.carrier, dst.carrier, distance, 1);
                    if (margin <= 0) return;
                    pairs.push({ cid: c.id, src: src, dst: dst, distance: distance, gap: margin / c.base });
                });
            });
        });
        pairs.sort(function (a, b) {
            return b.gap - a.gap || (a.cid < b.cid ? -1 : a.cid > b.cid ? 1 : 0) ||
                (a.src.dock.id < b.src.dock.id ? -1 : a.src.dock.id > b.src.dock.id ? 1 : 0) || (a.dst.dock.id < b.dst.dock.id ? -1 : a.dst.dock.id > b.dst.dock.id ? 1 : 0);
        });
        const taken = [];
        pairs.forEach(function (p) {
            if (taken.length >= K.FLOW_PAIRS) return;
            if (taken.some(function (t) { return t.cid === p.cid || t.dst === p.dst; })) return;
            taken.push(p);
        });
        const rng = ST.rng.stream(world.seed, 'flow', world.loc.g, Math.floor(toDay));
        const moves = [];
        taken.forEach(function (p) {
            const j = rng.range(0.8, 1.2);
            const cap = Math.floor(Math.min(0.2 * p.src.goods[p.cid].stock, 0.2 * p.dst.goods[p.cid].gs.S) * days * j);
            const qty = cargoLimit(p, cap);
            if (qty >= 1) moves.push({ p: p, qty: qty });
        });
        if (!moves.length) return [];
        if (!world.markets) world.markets = {};
        const entries = {};
        const entryOf = function (st) {
            if (!entries[st.dock.id]) {
                const stock = {};
                // a market entry lists every good (save-clamp fills missing ones with 0 and rounds): the trade snapshot format, so untouched goods keep their current rounded value
                ST.goods.LIST.forEach(function (c) { stock[c.id] = Math.max(0, Math.round(st.goods[c.id].stock)); });
                entries[st.dock.id] = world.markets[st.dock.id] = { day: world.day, stock: stock };
            }
            return entries[st.dock.id];
        };
        moves.forEach(function (m) {
            const a = entryOf(m.p.src);
            const b = entryOf(m.p.dst);
            // whole units leave one dock and arrive at the other, on top of the rounded current values: the sum of the good over all docks is conserved exactly
            a.stock[m.p.cid] -= m.qty;
            b.stock[m.p.cid] += m.qty;
        });
        return moves.map(function (m) { return { cid: m.p.cid, from: m.p.src.dock.id, to: m.p.dst.dock.id, qty: m.qty }; });
    }

    // Market state only changes by whole days, so nothing is pruned while the clock stays inside one day.
    function advance(world, fromDay, toDay) {
        const now = toDay === undefined ? world.day : toDay;
        if (fromDay !== undefined && Math.floor(now) <= Math.floor(fromDay)) return;
        if (fromDay !== undefined) flow(world, fromDay, now);
        pruneMarkets(world, now);
        pruneMerchants(world, now);
    }

    const core = {
        ctxOf: ctxOf, goodState: goodState, midAt: midAt, stockNow: stockNow, untouchedStock: untouchedStock,
        spreadFor: spreadFor, buyUnit: buyUnit, sellUnit: sellUnit, hotFactor: hotFactor, tasteOf: tasteOf,
        rowOf: rowOf, ensureKnown: ensureKnown, pruneMarkets: pruneMarkets, jurisdiction: jurisdiction,
        normalise: normalise, ownerIndex: ownerIndex
    };

    ST.economy = {
        K: K,
        core: core,
        market: market,
        depth: depth,
        remember: remember,
        bestKnown: bestKnown,
        fuelPrice: fuelPrice,
        advance: advance,
        flow: flow,
        equilibrium: equilibrium,
        priceLevel: priceLevel,
        diploOf: diploOf,
        roomOf: roomOf,
        governmentOf: governmentOf,
        legalState: legalState,
        forbiddenTable: contrabandTable
    };
})(typeof window !== 'undefined' ? window : globalThis);
