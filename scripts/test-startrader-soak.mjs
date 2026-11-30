// StarTrader soak suite: a bot plays whole careers without a browser through the real modules in the order ST.flow uses them.
// Size: ST_SOAK_DAYS (game days per career, default 60), ST_SOAK_SEEDS (seeds per scenario, default 2), ST_SOAK_ONLY ("trader:0" runs one career).
import assert from 'node:assert/strict';
import { loadCore, check, summary, assertJsonSafe, jsonClone } from './startrader-test-kit.mjs';

const ST = loadCore();
const DAYS = Number(process.env.ST_SOAK_DAYS || 60);
const SEEDS = Number(process.env.ST_SOAK_SEEDS || 2);
const ONLY = process.env.ST_SOAK_ONLY || '';
const TRACE = !!process.env.ST_SOAK_TRACE;
const SCENARIOS = ['trader', 'smuggler', 'hunter', 'pirate'];
const DIFFICULTIES = ['normal', 'normal', 'hard', 'easy'];
const MAX_FLIGHT_TICKS = 60 * 60 * 25;
const MAX_STEPS_PER_DOCK = 6;
const C = ST.sim.C;
const K = ST.world.K;
const LADDER = {
    trader: ['mule', 'packhorse', 'caravel'],
    smuggler: ['drifter', 'caravel', 'stiletto'],
    hunter: ['wasp', 'corsair', 'stiletto'],
    pirate: ['corsair', 'marauder']
};
const DELIVERY = ['courier', 'passenger', 'cargo_supply'];
const HUNT = ['bounty_hunt', 'pirate_raid', 'privateer'];
const PREY = ['target', 'wing', 'convoy_lead', 'convoy_guard', 'prey'];
const MISSION_TYPES = {
    trader: DELIVERY, smuggler: DELIVERY.concat(['smuggling_run']), hunter: DELIVERY.concat(['bounty_hunt']),
    pirate: DELIVERY.concat(['smuggling_run', 'pirate_raid'])
};
// a mission is only worth the detour when it pays at least this much per travel day (a sparrow trader makes about that)
const MISSION_RATE = 250;
const RECKLESS = ['fight', 'run', 'flee', 'demand', 'bluff', 'call_help'];
const PIRACY = { pirate: 0.8, smuggler: 0.1, hunter: 0, trader: 0 };
const ROW_LEGAL = { trader: ['legal'], smuggler: ['legal', 'restricted', 'illegal'], hunter: ['legal'], pirate: ['legal', 'restricted', 'illegal'] };

class Failure extends Error {}

// Police scans and their finds are counted for the career that is flying (smuggling must carry a real risk).
let CURRENT = null;
const realScan = ST.law.scan;
ST.law.scan = function (...args) {
    const res = realScan.apply(this, args);
    if (CURRENT) {
        CURRENT.st.scans += 1;
        if (res && res.outcome === 'found') CURRENT.st.finds += 1;
    }
    return res;
};

const count = (map, key, n = 1) => { map[key] = (map[key] || 0) + n; };
const sum = (map) => Object.keys(map).reduce((a, k) => a + map[k], 0);

class Career {
    constructor(scenario, index) {
        this.scenario = scenario;
        this.index = index;
        this.seed = 'soak-' + scenario + '-' + index;
        this.difficulty = DIFFICULTIES[index % DIFFICULTIES.length];
        this.rng = ST.rng.stream(this.seed, 'bot');
        this.world = ST.world.create({ seed: this.seed, scenario: scenario, name: 'Bot ' + scenario, difficulty: this.difficulty });
        this.day0 = this.world.day;
        this.sim = null;
        this.goal = null;
        this.pending = 0;
        this.refused = {};
        this.accepted = new Set();
        this.dead = false;
        this.sold = 0;
        this.series = [];
        this.lastSeries = -99;
        this.st = {
            trades: 0, tradeProfit: 0, jumps: 0, gates: 0, flights: 0, flightTicks: 0, maxFlightTicks: 0, ticks: 0, tickMs: 0, hails: {}, outcomes: {},
            fights: 0, deaths: [], missionsDone: 0, missionsTaken: 0, calls: 0, boughtFuel: 0, saves: 0, ships: [], loans: 0, refusedDocks: 0,
            piracy: 0, kills: 0, fines: 0, lawfulLandings: 0, contrabandLandings: 0, scans: 0, finds: 0
        };
        this.watchBucket = -1;
        this.fuelCall = false;
    }

    // ---- checks -------------------------------------------------------------------------------------------------------

    fail(msg) {
        const w = this.world;
        throw new Failure(this.seed + ' day ' + (w.day - this.day0).toFixed(2) + ' tick ' + (this.sim ? this.sim.tick : '-') + ': ' + msg);
    }

    finite(v, what) {
        if (typeof v !== 'number' || !Number.isFinite(v)) this.fail(what + ' is ' + v);
    }

    cheap() {
        const w = this.world;
        const p = w.player;
        const stats = ST.ships.stats(p.ship);
        this.finite(p.credits, 'credits');
        this.finite(p.debt, 'debt');
        if (p.credits < 0 || p.credits > ST.player.K.CREDIT_CAP) this.fail('credits ' + p.credits);
        if (p.debt < 0 || p.debt > ST.player.K.DEBT_CAP) this.fail('debt ' + p.debt);
        if (!(p.ship.hp >= 0 && p.ship.hp <= stats.hp + 1e-6)) this.fail('hull ' + p.ship.hp + ' of ' + stats.hp);
        if (!(p.ship.fuel >= 0 && p.ship.fuel <= stats.fuel + 1e-6)) this.fail('fuel ' + p.ship.fuel + ' of ' + stats.fuel);
        const used = ST.ships.cargoUsed(p, w);
        if (used > stats.cargo + 1e-6) this.fail('cargo ' + used + ' of ' + stats.cargo);
        Object.keys(p.cargo).forEach((id) => { if (!(p.cargo[id].qty >= 0)) this.fail('cargo ' + id + ' ' + p.cargo[id].qty); });
        const s = this.sim;
        if (s && s.ents.length) {
            const e = s.ents[0];
            ['x', 'y', 'vx', 'vy', 'hp', 'energy', 'heading'].forEach((k) => this.finite(e[k], 'player ent ' + k));
            if (e.hp > e.maxHp + 1e-6) this.fail('ent hp above maximum');
            if (s.ents.length > C.MAX_SHIPS) this.fail('too many ships');
        }
    }

    deep(label) {
        try {
            assertJsonSafe(this.world, 'world');
            if (this.sim) assertJsonSafe(this.sim, 'sim');
        } catch (err) {
            this.fail(label + ' ' + err.message);
        }
        this.cheap();
    }

    roundTrip(label) {
        const text = ST.save.export(this.world);
        const res = ST.save.import(text);
        if (!res.ok) this.fail('save ' + label + ' refused: ' + res.reason);
        if (res.warnings && res.warnings.length) this.fail('save ' + label + ' warnings ' + JSON.stringify(res.warnings));
        assert.deepStrictEqual(jsonClone(res.world), jsonClone(this.world), this.seed + ' save round trip differs at ' + label);
        this.st.saves += 1;
    }

    sample() {
        const day = this.world.day - this.day0;
        if (day - this.lastSeries < 5) return;
        this.lastSeries = day;
        this.series.push([Math.round(day), this.world.player.credits, ST.player.netWorth(this.world)]);
    }

    // ---- the clock ----------------------------------------------------------------------------------------------------

    flush() {
        const days = this.pending;
        this.pending = 0;
        if (days > 0) ST.world.advance(this.world, days);
    }

    // ---- docked -------------------------------------------------------------------------------------------------------

    dockOf() { return ST.galaxy.dock(this.world.seed, this.world.loc.dock); }

    run() {
        let guard = 0;
        CURRENT = this;
        while (!this.dead && this.world.day - this.day0 < DAYS) {
            if (++guard > 4000) this.fail('the career does not progress');
            if (this.world.loc.dock) this.dockPhase();
            else this.flightPhase();
        }
        this.flush();
        this.deep('end');
        this.roundTrip('end');
        return this;
    }

    dockPhase() {
        const w = this.world;
        const dock = this.dockOf();
        this.cheap();
        this.deep('dock');
        this.roundTrip('dock ' + dock.id);
        this.sample();
        const p = w.player;
        this.collectMissions();
        if (dock.services.admin && ST.law.claimBounties(w, dock).ok) this.st.kills += 0;
        this.payLaw(dock);
        this.sellCargo(dock);
        this.service(dock);
        this.upgrade(dock);
        this.takeMissions(dock);
        this.chooseGoal(dock);
        this.service(dock);
        if (TRACE) console.log('  d' + (w.day - this.day0).toFixed(1) + ' ' + dock.id + ' cr ' + p.credits + ' debt ' + p.debt + ' hp ' + p.ship.hp + ' fuel ' + p.ship.fuel.toFixed(1) + ' cargo ' + JSON.stringify(Object.keys(p.cargo).map((k) => k + ':' + p.cargo[k].qty)) + ' goal ' + JSON.stringify(this.goal) + ' missions ' + this.active().map((m) => m.type + ':' + m.state).join(','));
        this.deep('dock end');
        if (p.credits < 0) this.fail('credits below zero');
        const r = ST.world.launch(w);
        if (!r || r.ok === false) {
            this.refused[dock.id] = w.day;
            this.st.refusedDocks += 1;
            if (!r || r.reason === undefined) this.fail('launch failed');
            // a refused launch (hard career in flight, or the like) is not a failure; wait a day at the dock
            ST.world.advance(w, 1);
            return;
        }
        this.sim = ST.sim.create(w, { from: 'dock', dockId: dock.id });
        this.startSim();
    }

    startSim() {
        this.pending = 0;
        this.watchBucket = -1;
        this.flightTicks = 0;
        this.st.flights += 1;
        this.hostileSince = 0;
        this.presetNav();
    }

    payLaw(dock) {
        const w = this.world;
        Object.keys(w.player.legal || {}).forEach((key) => {
            const st = ST.law.status(w, key);
            if ((st.fine > 0 || st.bounty > 0) && st.state !== 'fugitive' && w.player.credits >= st.fine + 1.25 * st.bounty + 100) {
                if (ST.law.payFine(w, key).ok) this.st.fines += 1;
            }
        });
        const p = w.player;
        if (p.debt > 0 && p.credits > p.debt + 3000) ST.player.repay(w, p.debt);
    }

    sellCargo(dock) {
        const w = this.world;
        const p = w.player;
        Object.keys(p.cargo).slice().forEach((cid) => {
            const e = p.cargo[cid];
            if (!e || e.qty <= 0) return;
            const forced = this.goal && this.goal.dockId === dock.id;
            const rows = ST.economy.market(w, dock).goods[cid];
            if (!rows || !rows.canSell) return;
            if (!forced && rows.sell < 1.05 * (rows.avgCost || 1e9) && this.heldDays(cid) < 12) return;
            for (let n = 0; n < 4; n++) {
                const q = ST.economy.quote(w, dock, cid, 1, 'sell');
                const max = q.max;
                if (!max) break;
                const have = p.cargo[cid] ? p.cargo[cid].qty : 0;
                const qty = Math.min(max, have);
                if (qty < 1) break;
                const res = ST.economy.trade(w, dock, cid, qty, 'sell');
                if (!res.ok) break;
                if (TRACE) console.log('    sold ' + qty + ' ' + cid + ' for ' + res.total + ' profit ' + res.profit + ' avgCost ' + rows.avgCost + ' at ' + dock.id);
                this.st.trades += 1;
                this.st.tradeProfit += res.profit;
                this.sold += qty;
            }
        });
        Object.keys(p.cargo).forEach((cid) => { if (p.cargo[cid].qty === 0 && !p.cargo[cid].mission) delete this.heldSince[cid]; });
    }

    get heldSince() { return this._held || (this._held = {}); }

    heldDays(cid) {
        if (this.heldSince[cid] === undefined) this.heldSince[cid] = this.world.day;
        return this.world.day - this.heldSince[cid];
    }

    service(dock) {
        const w = this.world;
        const p = w.player;
        const stats = ST.ships.stats(p.ship);
        if (p.ship.hp < stats.hp && dock.services.shipyard > 0) ST.player.repair(w, dock);
        if (p.ship.fuel < stats.fuel) {
            const res = ST.player.refuel(w, dock);
            if (res && res.ok === false && res.reason === 'no_credits' && p.ship.fuel < 3) {
                const e = ST.player.emergencyFuel(w, 5);
                if (e.ok) this.st.boughtFuel += e.units;
            }
        }
        // a ship that cannot afford anything and holds nothing takes a small loan, like a player would
        if (p.credits < 150 && Object.keys(p.cargo).length === 0 && dock.services.admin && p.debt < 1500) {
            const lim = ST.player.loanLimit(w);
            const amt = Math.min(lim, 1000);
            if (amt >= ST.player.K.LOAN_MIN && ST.player.loan(w, amt).ok) this.st.loans += 1;
        }
        if (stats.escape === 0 && p.credits > 12000 && dock.services.outfitter > 0) this.buyItem(dock, 'escape_pod');
        if (p.credits > 25000 && dock.services.outfitter > 0) this.buyItem(dock, 'shield_1');
        if (this.scenario !== 'trader' && p.credits > 40000 && dock.services.outfitter > 0) this.buyItem(dock, 'shield_2');
        if (p.ship.fit.primary.length && dock.services.outfitter > 0) this.refillAmmo(dock);
    }

    buyItem(dock, id) {
        const w = this.world;
        const item = ST.equipment.get(id);
        const ship = w.player.ship;
        if (!item || ship.fit[item.slot].indexOf(id) >= 0) return;
        const free = ship.fit[item.slot].indexOf(null);
        if (free < 0) return;
        const price = item.price;
        if (w.player.credits < price * 2.5) return;
        ST.player.buyItem(w, dock, item.slot, free, id);
    }

    refillAmmo(dock) {
        const w = this.world;
        const stats = ST.ships.stats(w.player.ship);
        Object.keys(stats.ammoCap).forEach((id) => {
            const have = w.player.ship.ammo[id] || 0;
            if (have < stats.ammoCap[id] && w.player.credits > 600) ST.player.buyAmmo(w, dock, id, stats.ammoCap[id] - have);
        });
    }

    upgrade(dock) {
        const w = this.world;
        const p = w.player;
        if (dock.services.shipyard < 1) return;
        const ladder = LADDER[this.scenario];
        const have = ladder.indexOf(p.ship.hull);
        for (let i = ladder.length - 1; i > have; i--) {
            const offer = ST.player.shipOffer(w, dock, ladder[i]);
            if (offer.ok && offer.net + 300 <= p.credits) {
                const res = ST.player.buyShip(w, dock, ladder[i]);
                if (res.ok) {
                    this.st.ships.push([Math.round(w.day - this.day0), ladder[i]]);
                    if (!this.firstUpgrade) this.firstUpgrade = Math.round(w.day - this.day0);
                    return;
                }
            }
        }
    }

    // ---- missions -----------------------------------------------------------------------------------------------------

    active() { return (this.world.missions && this.world.missions.active) || []; }

    collectMissions() {
        const act = new Set(this.active().map((m) => m.id));
        this.accepted.forEach((id) => { if (!act.has(id)) this.accepted.delete(id); });
    }

    takeMissions(dock) {
        const w = this.world;
        if (!dock.services.cantina && !dock.services.admin) return;
        const gal = ST.world.galaxy(w);
        const types = MISSION_TYPES[this.scenario];
        const stats = ST.ships.stats(w.player.ship);
        const offers = ST.missions.board(w, dock)
            .filter((m) => types.indexOf(m.type) >= 0 && m.state === 'offered')
            // an honest captain does not start a chain that ends in a black-market run
            .filter((m) => PIRACY[this.scenario] > 0 || !(m.data && m.data.chain && ST.missionsData.CHAINS[m.data.chain.id] && ST.missionsData.CHAINS[m.data.chain.id].blackMarket))
            .map((m) => {
                const toS = ST.galaxy.parseId(m.targetSystem || m.to).s;
                const route = ST.routes.plan(gal, w.loc.s, toS, stats);
                return { m: m, route: route, toS: toS };
            })
            .filter((o) => o.route.ok && o.route.jumps <= 4 && o.m.deadline - w.day > o.route.days * 1.6 + 2)
            .filter((o) => o.m.reward / (o.route.days + 1.5) >= MISSION_RATE)
            .sort((a, b) => b.m.reward / (b.route.days + 2) - a.m.reward / (a.route.days + 2));
        for (const o of offers) {
            if (this.active().length >= 2) break;
            if (o.m.type === 'cargo_supply' && !this.canSupply(o.m)) continue;
            const res = ST.missions.accept(w, dock, o.m.id);
            if (res.ok) {
                this.accepted.add(o.m.id);
                this.st.missionsTaken += 1;
            }
        }
    }

    canSupply(m) {
        return !!m.cargo && ST.player.cargoQty(this.world, m.cargo) >= m.qty;
    }

    missionGoal() {
        const w = this.world;
        const gal = ST.world.galaxy(w);
        const stats = ST.ships.stats(w.player.ship);
        const list = this.active().filter((m) => m.state === 'active' || m.state === 'ready').slice()
            .sort((a, b) => a.deadline - b.deadline);
        for (const m of list) {
            const hunting = m.state === 'active' && m.targetSystem && HUNT.indexOf(m.type) >= 0;
            const destSystem = hunting ? m.targetSystem : (m.state === 'active' && m.targetSystem && DELIVERY.indexOf(m.type) < 0 ? m.targetSystem : m.to);
            const p = ST.galaxy.parseId(destSystem);
            if (!p || p.g !== w.loc.g) continue;
            const route = ST.routes.plan(gal, w.loc.s, p.s, stats);
            if (!route.ok) continue;
            return { s: p.s, dockId: hunting ? null : (p.b === null ? m.to : destSystem), purpose: 'mission', mission: m.id, hunt: hunting };
        }
        return null;
    }

    // ---- trade planning -----------------------------------------------------------------------------------------------

    chooseGoal(dock) {
        const w = this.world;
        const mg = this.missionGoal();
        const gal = ST.world.galaxy(w);
        const stats = ST.ships.stats(w.player.ship);
        if (mg && (mg.dockId !== dock.id)) {
            this.goal = mg;
            this.buyForRoute(dock, mg);
            return;
        }
        const best = this.bestTrade(dock);
        if (best) {
            this.buy(dock, best);
            this.goal = { s: best.s, dockId: best.dockId, purpose: 'trade' };
            return;
        }
        // nothing known to sell at a profit: explore the nearest system whose prices are unknown
        const known = (w.known[w.loc.g] && w.known[w.loc.g].prices) || {};
        const cands = ST.routes.neighbors(gal, w.loc.s, stats).filter((h) => h.fuel <= w.player.ship.fuel + 1e-9)
            .map((h) => ({ h: h, docks: ST.galaxy.dockables(gal.systems[h.to]) }))
            .filter((c) => c.docks.length);
        const fresh = cands.filter((c) => c.docks.every((d) => !known[d.id]));
        const pool = (fresh.length ? fresh : cands).slice(0, 3);
        const local = ST.galaxy.dockables(gal.systems[w.loc.s]).filter((d) => d.id !== dock.id && !known[d.id]);
        if (local.length && this.rng.chance(0.5)) {
            this.goal = { s: w.loc.s, dockId: this.rng.pick(local).id, purpose: 'explore' };
        } else if (pool.length) {
            const c = this.rng.pick(pool);
            this.goal = { s: c.h.to, dockId: this.rng.pick(c.docks).id, purpose: 'explore' };
        } else {
            this.goal = { s: w.loc.s, dockId: dock.id, purpose: 'wait' };
        }
    }

    buyForRoute(dock, goal) {
        // cargo for a delivery mission that asks the player to supply it is bought here when the market has it
        const m = this.active().find((x) => x.id === goal.mission);
        if (!m || m.type !== 'cargo_supply' || !m.cargo) return;
        const need = m.qty - ST.player.cargoQty(this.world, m.cargo);
        if (need > 0) {
            const q = ST.economy.quote(this.world, dock, m.cargo, 1, 'buy');
            if (q.max >= need) ST.economy.trade(this.world, dock, m.cargo, need, 'buy');
        }
    }

    bestTrade(dock) {
        const w = this.world;
        const gal = ST.world.galaxy(w);
        const stats = ST.ships.stats(w.player.ship);
        const market = ST.economy.market(w, dock);
        const legalOk = ROW_LEGAL[this.scenario];
        const fuelUnit = market.fuel || 10;
        let best = null;
        market.rows.forEach((row) => {
            if (!row.available || row.room === 'none' || legalOk.indexOf(row.legal) < 0 || row.id === 'fuel_gas') return;
            const q = ST.economy.quote(w, dock, row.id, 1, 'buy');
            if (!q.ok) return;
            const maxUnits = Math.min(q.max, 60);
            if (maxUnits < 1) return;
            ST.economy.bestKnown(w, row.id, 'sell').forEach((e) => {
                if (e.dockId === dock.id || (e.stale && e.age > 40)) return;
                const route = ST.routes.plan(gal, w.loc.s, e.s, stats);
                if (!route.ok || route.jumps > 5) return;
                // the price rises with every unit bought and falls with every unit sold: look at several sizes
                [0.25, 0.5, 0.75, 1].forEach((f) => {
                    const units = Math.max(1, Math.floor(maxUnits * f));
                    const qq = ST.economy.quote(w, dock, row.id, units, 'buy');
                    if (!qq.ok) return;
                    const impact = Math.max(0, qq.total / (units * row.buy) - 1);
                    const revenue = e.price * units * (1 - impact) * 0.94;
                    const profit = revenue - qq.total - route.fuel * fuelUnit * 1.5;
                    const score = profit / (route.days + 1);
                    if (profit > 30 && profit > 0.08 * qq.total && (!best || score > best.score)) {
                        best = { score: score, cid: row.id, units: units, s: e.s, dockId: e.dockId, route: route, expect: e.price, age: e.age, buyAt: row.buy };
                    }
                });
            });
        });
        return best;
    }

    buy(dock, best) {
        const w = this.world;
        const reserve = 60 + best.route.fuel * (dock ? ST.economy.fuelPrice(w, dock) : 10);
        let units = best.units;
        while (units > 0) {
            const q = ST.economy.quote(w, dock, best.cid, units, 'buy');
            if (q.ok && w.player.credits - q.total >= Math.min(reserve, w.player.credits * 0.2)) break;
            units = Math.floor(units * 0.8) - (units < 6 ? 1 : 0);
        }
        if (units < 1) return;
        const res = ST.economy.trade(w, dock, best.cid, units, 'buy');
        if (TRACE) console.log('    bought ' + units + ' ' + best.cid + ' at ' + dock.id + ' total ' + res.total + ' (row ' + best.buyAt + ') expecting ' + best.expect + ' at ' + best.dockId + ' age ' + best.age);
        if (res.ok) {
            this.st.trades += 1;
            this.heldSince[best.cid] = w.day;
        }
    }

    // ---- flight -------------------------------------------------------------------------------------------------------

    nextHop() {
        const w = this.world;
        const g = this.goal;
        if (!g || g.s === w.loc.s) return null;
        const gal = ST.world.galaxy(w);
        const route = ST.routes.plan(gal, w.loc.s, g.s, ST.ships.stats(w.player.ship));
        if (!route.ok || route.path.length < 2) return null;
        return { to: route.path[1], fuel: route.hops[0].fuel };
    }

    presetNav() {
        const hop = this.nextHop();
        if (hop && this.hopOk(hop)) ST.sim.setNav(this.sim, { kind: 'jump', id: hop.to });
    }

    hopOk(hop) { return this.world.player.ship.fuel + 1e-9 >= hop.fuel; }

    dockBody() {
        const sim = this.sim;
        const g = this.goal;
        const ids = sim.info.docks;
        if (!ids.length) return null;
        let pick = g && g.s === this.world.loc.s && g.dockId && ids.indexOf(g.dockId) >= 0 ? g.dockId : null;
        const open = ids.filter((id) => !(this.refused[id] !== undefined && this.world.day - this.refused[id] < 3));
        if (!pick || (this.refused[pick] !== undefined && this.world.day - this.refused[pick] < 3)) pick = open.length ? this.rng.pick(open) : ids[0];
        return pick;
    }

    // What the autopilot should do now: 'jump', 'dock' or 'hunt'.
    intent() {
        const w = this.world;
        let g = this.goal;
        if (g && g.purpose === 'mission') {
            const m = this.active().find((x) => x.id === g.mission);
            if (!m) this.goal = g = null;
            else if (g.hunt && m.state === 'ready') this.goal = g = { s: ST.galaxy.parseId(m.to).s, dockId: m.to, purpose: 'mission', mission: m.id, hunt: false };
        }
        const hop = this.nextHop();
        if (g && g.s !== w.loc.s && hop && this.hopOk(hop)) return { kind: 'jump', to: hop.to };
        if (g && g.hunt && g.s === w.loc.s) {
            const m = this.active().find((x) => x.id === g.mission);
            if (m && m.state === 'active' && this.huntTicks < 60 * 60 * 6) return { kind: 'hunt' };
        }
        return { kind: 'dock', id: this.dockBody() };
    }

    flightPhase() {
        const sim = this.sim;
        const w = this.world;
        if (!sim) this.fail('no sim in space');
        this.huntTicks = 0;
        this.buyFuelInFlight();
        let step = 0;
        for (;;) {
            if (this.dead) return;
            if (sim.end) {
                this.handleEnd();
                return;
            }
            if (sim.hail && sim.hail.state === 'open') {
                this.handleHail();
                continue;
            }
            if (++this.flightTicks > MAX_FLIGHT_TICKS) this.fail('flight timeout after ' + this.flightTicks + ' ticks, goal ' + JSON.stringify(this.goal) + ' nav ' + JSON.stringify(sim.nav) + ' ap ' + sim.autopilot);
            const input = this.decide();
            const t0 = process.hrtime.bigint();
            ST.sim.step(sim, w, input);
            this.st.tickMs += Number(process.hrtime.bigint() - t0) / 1e6;
            const stepped = sim.speed === 4 ? C.WARP : 1;
            this.st.ticks += stepped;
            this.st.flightTicks += stepped;
            this.pending += sim.speed * C.DT / K.SECONDS_PER_DAY;
            const events = ST.sim.drain(sim);
            for (let i = 0; i < events.length; i++) this.route(events[i]);
            this.watch();
            if (this.flightTicks % 120 === 0) {
                this.flush();
                this.cheap();
            }
            if (this.flightTicks % 1800 === 0) this.deep('flight');
            step += 1;
        }
    }

    preyOf(missionId) {
        const sim = this.sim;
        const p = sim.ents[0];
        let best = null;
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.hp <= 0 || e.flags.remove || e.flags.mission !== missionId || PREY.indexOf(e.flags.mrole) < 0) continue;
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            if (!best || d < best.d) best = { e: e, d: d };
        }
        return best ? best.e : null;
    }

    holdNear() {
        const sim = this.sim;
        const body = sim.bodies.find((b) => b.dock);
        if (body && !(sim.nav.kind === 'body' && sim.nav.id === body.id)) ST.sim.setNav(sim, { kind: 'body', id: body.id });
        if (body) ST.sim.setAutopilot(sim, true);
    }

    route(ev) {
        const w = this.world;
        if (TRACE && ['fire', 'shield', 'blast', 'jumpin', 'jumpout', 'launch', 'spawn', 'despawn', 'pod'].indexOf(ev.type) < 0) {
            (this.ring || (this.ring = [])).push('t' + this.sim.t.toFixed(0) + ' ' + JSON.stringify(ev).slice(0, 160));
            if (this.ring.length > 25) this.ring.shift();
        }
        if ((ev.type === 'crime' || ev.type === 'kill') && ST.law.onSimEvent) ST.law.onSimEvent(w, ev);
        if (ST.missions.SIM_TYPES.indexOf(ev.type) >= 0) ST.missions.onEvent(w, ev);
        if (ev.type === 'kill' && ev.byPlayer) this.st.kills += 1;
        if (ev.type === 'death' && ev.id === 1) {
            this.deathEv = ev;
            ['x', 'y', 'vx', 'vy'].forEach((k) => this.finite(ev[k], 'death event ' + k));
            if (typeof ev.pod !== 'boolean') this.fail('death event without pod flag');
        }
        if (ev.type === 'spawn') this.finite(ev.x, 'spawn x');
    }

    watch() {
        const sim = this.sim;
        const bucket = Math.floor(sim.tick / 60);
        if (bucket === this.watchBucket) return;
        this.watchBucket = bucket;
        const res = ST.missions.watch(this.world, sim);
        if (res && res.specs) res.specs.forEach((spec) => ST.sim.spawn(sim, this.world, spec));
    }

    // Fuel for the next hop is missing and the ship is not near a dock it can reach: call for help, like a stranded player.
    buyFuelInFlight() {
        const w = this.world;
        const hop = this.nextHop();
        if (!hop || this.hopOk(hop)) return;
        if (this.rng.chance(0.5)) return;
        const res = ST.sim.callForHelp(this.sim, w);
        if (!res.ok) return;
        this.st.calls += 1;
        const convo = ST.dialogue.open(w, this.sim, this.sim.hail);
        if (convo.choices.some((c) => c.id === 'fuel')) {
            ST.dialogue.choose(w, this.sim, convo, 'fuel');
            const c2 = convo.choices.find((c) => c.id === 'fill' && c.enabled);
            if (c2) ST.dialogue.choose(w, this.sim, convo, 'fill');
            if (convo.node === 'fueled') this.st.boughtFuel += 1;
        }
        this.closeConvo(convo, 'help');
    }

    handleHail() {
        const w = this.world;
        const sim = this.sim;
        const hail = sim.hail;
        const kind = hail.kind;
        const convo = ST.dialogue.open(w, sim, hail);
        count(this.st.hails, kind);
        let guard = 0;
        while (!convo.done && guard++ < 16) {
            const open = convo.choices.filter((c) => c.enabled);
            if (!open.length) break;
            ST.dialogue.choose(w, sim, convo, this.answer(open, kind));
        }
        count(this.st.outcomes, kind + ':' + convo.node);
        this.closeConvo(convo, kind);
    }

    // A seeded random answer; one hail in seven is answered recklessly (any choice), the others avoid the violent ones.
    answer(open, kind) {
        const calm = open.filter((c) => RECKLESS.indexOf(c.id) < 0);
        const reckless = this.rng.chance(1 / 7) || !calm.length;
        if (reckless) {
            this.recklessAt = this.sim ? this.sim.t : 0;
            count(this.st.outcomes, 'reckless:' + kind);
        }
        return this.rng.pick(reckless ? open : calm).id;
    }

    closeConvo(convo, kind) {
        const w = this.world;
        const sim = this.sim;
        const out = ST.dialogue.close(w, sim, convo);
        ST.simHails.applyAll(sim, w, out);
        if (sim.hail) this.fail('a closed conversation left the hail open (' + kind + ')');
        this.cheap();
    }

    hostiles() {
        const sim = this.sim;
        const list = [];
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.hp <= 0 || e.disabled > 0 || e.cloaked) continue;
            const d = Math.hypot(e.x - sim.ents[0].x, e.y - sim.ents[0].y);
            if (d > 3500) continue;
            if (e.stance === 'hostile' || (e.ai.state === 'attack' && e.ai.target === 1)) list.push({ e: e, d: d });
        }
        return list.sort((a, b) => a.d - b.d);
    }

    decide() {
        const sim = this.sim;
        const w = this.world;
        const p = sim.ents[0];
        const idle = { thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false, boost: false };
        if (sim.end || p.flags.docking || sim.jump) return idle;
        const foes = this.hostiles();
        if (foes.length) {
            if (sim.speed !== 1) ST.sim.setSpeed(sim, 1);
            if (!this.inFight) {
                this.inFight = true;
                this.st.fights += 1;
            }
            const t = foes[0].e;
            if (sim.target !== t.id) ST.sim.setTarget(sim, t.id);
            if (p.hp < 0.3 * p.maxHp && this.tryFlee()) return idle;
            const d = foes[0].d;
            return {
                thrust: d > 700 ? 1 : (d < 250 ? -0.4 : 0.3), turn: 0, fire: d < 1500, fire2: d < 2500 && sim.tick % 120 === 0,
                aimX: t.x + (t.vx - p.vx) * 0.25, aimY: t.y + (t.vy - p.vy) * 0.25, aim: true, boost: false
            };
        }
        this.inFight = false;
        const it = this.intent();
        if (this.pirateHunt()) return idle;
        if (it.kind === 'hunt') {
            this.huntTicks += 1;
            const prey = this.preyOf(this.goal.mission);
            if (prey) {
                if (sim.target !== prey.id) ST.sim.setTarget(sim, prey.id);
                const d = Math.hypot(prey.x - p.x, prey.y - p.y);
                if (sim.speed !== 1) ST.sim.setSpeed(sim, 1);
                return {
                    thrust: d > 700 ? 1 : (d < 250 ? -0.4 : 0.3), turn: 0, fire: d < 1500, fire2: d < 2500 && sim.tick % 120 === 0,
                    aimX: prey.x + (prey.vx - p.vx) * 0.25, aimY: prey.y + (prey.vy - p.vy) * 0.25, aim: true, boost: false
                };
            }
            // nothing to hunt yet: wait near the middle of the system, the mission ships arrive by themselves
            if (!sim.autopilot && it.wait !== false) this.holdNear();
            return idle;
        }
        this.driveNav(it);
        if (sim.tick % 300 === 0) {
            if (!ST.sim.massLocked(sim) && !sim.jump && !p.flags.docking && this.hostiles().length === 0) ST.sim.setSpeed(sim, 4);
        }
        return idle;
    }

    tryFlee() {
        const sim = this.sim;
        const w = this.world;
        if (sim.jump) return true;
        const hop = ST.routes.neighbors(ST.world.galaxy(w), w.loc.s, ST.ships.stats(w.player.ship))
            .filter((h) => this.hopOk(h)).sort((a, b) => a.fuel - b.fuel)[0];
        if (!hop) return false;
        if (!ST.sim.canJump(sim, w).ok) return false;
        const res = ST.sim.requestJump(sim, w, hop.to);
        if (res.ok) {
            count(this.st.outcomes, 'flee:jump');
            this.fled = hop.to;
        }
        return res.ok;
    }

    huntNav() {
        const sim = this.sim;
        const list = ST.sim.contacts(sim).filter((c) => c.kind === 'ship' && c.mission);
        if (!list.length) return false;
        const t = list[0];
        ST.sim.setTarget(sim, t.id);
        return false;
    }

    // A pirate hails traders in range and demands their cargo (the trader conversation decides the rest).
    pirateHunt() {
        const sim = this.sim;
        const chance = PIRACY[this.scenario];
        if (!chance || sim.tick % 240 !== 0 || sim.hail || this.fled) return false;
        if (!this.rng.chance(chance * 0.3)) return false;
        const list = ST.sim.contacts(sim).filter((c) => c.kind === 'ship' && c.role === 'trader' && !c.hostile && c.dist < C.COMM_RANGE && !c.mission && this.weakerThanMe(c));
        if (!list.length) return false;
        ST.sim.setTarget(sim, list[0].id);
        const res = ST.sim.hail(sim, this.world);
        if (!res.ok) return false;
        const w = this.world;
        const convo = ST.dialogue.open(w, sim, sim.hail);
        count(this.st.hails, 'player:' + convo.tree);
        const demand = convo.choices.find((c) => c.id === 'demand' && c.enabled);
        if (demand) {
            ST.dialogue.choose(w, sim, convo, 'demand');
            count(this.st.outcomes, 'demand:' + convo.node);
            if (convo.node === 'comply') this.st.piracy += 1;
        }
        this.closeConvo(convo, 'player');
        return true;
    }

    weakerThanMe(c) {
        const hull = ST.hulls.get(c.hull);
        const mine = ST.ships.stats(this.world.player.ship);
        return !!hull && hull.hp <= 1.2 * mine.hp;
    }

    driveNav(it) {
        const sim = this.sim;
        const w = this.world;
        const p = sim.ents[0];
        if (sim.autopilot) return;
        if (it.kind === 'jump') {
            if (!(sim.nav.kind === 'jump' && sim.nav.id === it.to)) ST.sim.setNav(sim, { kind: 'jump', id: it.to });
            ST.sim.setAutopilot(sim, true);
            return;
        }
        if (it.kind === 'dock') {
            const body = sim.bodies.find((b) => b.id === it.id);
            if (!body) {
                ST.sim.setNav(sim, null);
                return;
            }
            const d = Math.hypot(p.x - body.x, p.y - body.y);
            if (d < body.land + 50 || (d < body.r + 3000 && Math.hypot(p.vx, p.vy) < C.DOCK_SPEED)) {
                const res = ST.sim.requestDock(sim, w);
                if (res.ok) return;
                if (res.reason === 'refused') {
                    this.refused[it.id] = w.day;
                    this.st.refusedDocks += 1;
                }
            }
            if (!(sim.nav.kind === 'body' && sim.nav.id === it.id)) ST.sim.setNav(sim, { kind: 'body', id: it.id });
            ST.sim.setAutopilot(sim, true);
        }
    }

    // ---- ends ---------------------------------------------------------------------------------------------------------

    // A landing in a policed lawful system (security 1 or more), and whether the hold held goods that system forbids.
    noteLanding() {
        const w = this.world;
        const j = ST.law.jurisdiction(w);
        if (j.government === 'anarchy' || j.government === 'pirate' || j.security < 1) return;
        this.st.lawfulLandings += 1;
        const table = ST.law.contraband(w, j.factionKey, j.government);
        if (Object.keys(w.player.cargo).some((cid) => table[cid] && w.player.cargo[cid].qty > 0)) this.st.contrabandLandings += 1;
    }

    handleEnd() {
        const sim = this.sim;
        const w = this.world;
        const end = sim.end;
        this.flush();
        this.fled = null;
        if (end.kind === 'death') {
            this.die();
            return;
        }
        if (end.kind === 'dock') {
            const r = ST.world.land(w, sim, end.dockId);
            if (r && r.ok === false) {
                if (r.reason !== 'refused') this.fail('land refused with ' + r.reason);
                this.refused[end.dockId] = w.day;
                this.st.refusedDocks += 1;
                ST.sim.resume(sim);
                return;
            }
            this.noteLanding();
            this.sim = null;
            delete w.flags.inFlight;
            return;
        }
        const fromS = w.loc.s;
        const gate = end.kind === 'gate';
        const r = gate ? ST.world.gateJump(w, sim) : ST.world.jump(w, sim, end.toS);
        if (!r || r.ok === false) {
            if (['fuel', 'range', 'no_credits'].indexOf(r && r.reason) < 0) this.fail('jump failed with ' + (r && r.reason));
            ST.sim.resume(sim);
            this.goal = null;
            return;
        }
        if (ST.course && ST.course.step) ST.course.step(w);
        this.st.jumps += 1;
        if (gate) this.st.gates += 1;
        this.sim = ST.sim.create(w, { from: gate ? 'gate' : 'jump', fromS: fromS });
        this.startSim();
    }

    die() {
        const w = this.world;
        const sim = this.sim;
        const killer = sim.end.killer ? ST.sim.ent(sim, sim.end.killer) : null;
        const cause = killer ? killer.role + ':' + killer.hull : 'unknown';
        // the flow lets the wreck burn for a moment before it asks the world what became of the pilot
        for (let i = 0; i < 90 && !this.dead; i++) {
            ST.sim.step(sim, w, { thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false, boost: false });
            ST.sim.drain(sim);
        }
        if (TRACE) console.log('  DEATH ring: ' + (this.ring || []).join(' | ') + ' hail history ' + JSON.stringify(this.st.outcomes));
        const wanted = Object.keys(w.player.legal || {}).some((k) => ['wanted', 'fugitive'].indexOf(ST.law.status(w, k).state) >= 0);
        const res = ST.world.death(w, sim);
        this.st.deaths.push({ day: Math.round(w.day - this.day0), outcome: res.outcome, cause: cause, reckless: this.recklessAt !== undefined && sim.t - this.recklessAt < 120, wanted: wanted, job: !!(killer && killer.flags && killer.flags.mission), hull: w.player.ship.hull, system: sim.info.systemId, danger: sim.info.danger });
        this.sim = null;
        if (w.flags.dead) {
            this.dead = true;
            return;
        }
        this.goal = null;
    }
}

// ---- driver --------------------------------------------------------------------------------------------------------

const results = [];
const careers = [];
SCENARIOS.forEach((scenario) => { for (let i = 0; i < SEEDS; i++) if (!ONLY || ONLY === scenario + ':' + i) careers.push([scenario, i]); });

for (const [scenario, index] of careers) {
    await check('soak-' + scenario + '-' + index, () => {
        const t0 = Date.now();
        const c = new Career(scenario, index);
        c.run();
        const w = c.world;
        const days = w.day - c.day0;
        const s = c.st;
        const p = w.player;
        results.push({ c: c, days: days, ms: Date.now() - t0 });
        assert.ok(c.dead || days >= DAYS, scenario + ' ' + index + ' played only ' + days + ' days');
        assert.ok(p.stats.jumps > 0 || c.dead, scenario + ' ' + index + ' never jumped');
        assert.ok(s.flights > 0 && s.ticks > 0);
        // design checks on the numbers (the bot answers one hail in seven recklessly a captain with a bounty on the head is hunted and a ship of the captain's own job (a VIP's ambush) is a risk taken; those deaths are the player's own doing)
        const startNet = c.series[0][2];
        c.series.filter((x) => x[0] <= 20).forEach((x) => assert.ok(x[2] <= startNet + 60000, scenario + ' ' + index + ' got rich within ' + x[0] + ' days: ' + x[2]));
        s.deaths.filter((d) => !d.reckless && !d.wanted && !d.job && d.danger <= 1 && scenario === 'trader').forEach((d) => assert.fail('a trader died in safe space without provoking it: ' + JSON.stringify(d)));
        assert.ok(c.dead || s.trades + p.stats.missions + s.kills > 0, scenario + ' ' + index + ' found no way to earn: trades ' + s.trades + ' missions ' + p.stats.missions + ' kills ' + s.kills + ' days ' + days.toFixed(1) + ' dead ' + c.dead);
        console.log('NOTE ' + scenario + ':' + index + ' ' + c.difficulty + ' days ' + days.toFixed(1) + ' credits ' + p.credits + ' net ' + ST.player.netWorth(w) +
            ' ticks ' + s.ticks + ' ' + (Date.now() - t0) + ' ms');
    });
}

// ---- report --------------------------------------------------------------------------------------------------------

console.log('\nSOAK REPORT (' + DAYS + ' days per career)');
for (const r of results) {
    const c = r.c;
    const s = c.st;
    const p = c.world.player;
    const days = Math.max(1, r.days);
    console.log([
        c.scenario + ':' + c.index + ' ' + c.difficulty, 'days ' + r.days.toFixed(1),
        'credits ' + p.credits, 'debt ' + p.debt, 'net ' + ST.player.netWorth(c.world),
        'profit/day ' + Math.round((ST.player.netWorth(c.world) - c.series[0][2]) / days),
        'ship ' + p.ship.hull, 'first upgrade day ' + (c.firstUpgrade === undefined ? '-' : c.firstUpgrade)
    ].join(' | '));
    console.log('    series (day, credits, net): ' + c.series.map((x) => x.join('/')).join(' '));
    console.log('    trades ' + s.trades + ' (profit ' + s.tradeProfit + ') jumps ' + s.jumps + ' gates ' + s.gates + ' missions taken ' + s.missionsTaken +
        ' done ' + p.stats.missions + ' kills ' + s.kills + ' piracy ' + s.piracy + ' fights ' + s.fights + ' fines paid ' + s.fines + ' loans ' + s.loans +
        ' fuel calls ' + s.calls + ' saves ' + s.saves +
        ' | lawful landings ' + s.lawfulLandings + ' (with contraband ' + s.contrabandLandings + ') scans ' + s.scans + ' finds ' + s.finds);
    console.log('    hails ' + JSON.stringify(s.hails) + ' outcomes ' + JSON.stringify(s.outcomes));
    console.log('    deaths ' + JSON.stringify(s.deaths) + ' flights ' + s.flights + ' ticks/flight ' + Math.round(s.flightTicks / Math.max(1, s.flights)) +
        ' mean tick ' + (s.tickMs / Math.max(1, s.ticks)).toFixed(3) + ' ms');
}
summary();
