/* StarTrader world: world creation, the clock, launch, docking, jumps, arrival, death and the summary. DOM-free. */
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
        START_DAY: 3200, SECONDS_PER_DAY: 144, NEWS_DAYS: 45, REP_FLOOR: -20, REP_DRIFT_DAYS: 5, STRAIN_DMG: 0.3,
        ADVANCE_MAX: 400, DIPLO_KEEP: 8, SEED_MAX: 64, STRAIN_DAYS: 1.5, NEWS_CAP: 60,
        // Reputation set at the start (rule 1): owner, other majors, own clan, other clans, foe major.
        START_REP: {
            trader: { owner: 20, majors: 5 },
            smuggler: { owner: -5, clans: 10 },
            hunter: { owner: 15, majors: 5, clans: -20 },
            pirate: { home: 30, clans: 10, foe: -30 }
        },
        PIRATE_BOUNTY: 2500
    });

    const DIFFICULTIES = ['easy', 'normal', 'hard'];

    function text(key, params) { return ST.util.text(key, params || {}); }

    // ---- queries ------------------------------------------------------------------------------

    function galaxyOf(world) { return ST.galaxy.galaxy(world.seed, world.loc.g); }
    function systemOf(world) { return ST.galaxy.system(world.seed, world.loc.g, world.loc.s); }
    function dockOf(world) { return world.loc.dock ? ST.galaxy.dock(world.seed, world.loc.dock) : null; }

    // The state of one galaxy; created and stored (advanced to the current day) when missing, never advanced otherwise.
    function diplo(world, g) {
        const gg = g === undefined ? world.loc.g : g;
        if (!world.diplo[gg]) {
            const st = ST.diplomacy.init(world.seed, gg);
            if (!st) return null;
            ST.diplomacy.advance(world.seed, st, world.day);
            world.diplo[gg] = st;
        }
        return world.diplo[gg];
    }

    // The mission module's answer ({ changed, msgs }); an absent module or a throwing one gives the empty answer.
    function notify(world, ev) {
        let res = null;
        if (ST.missions && typeof ST.missions.onEvent === 'function') res = ST.missions.onEvent(world, ev);
        return {
            msgs: res && Array.isArray(res.msgs) ? res.msgs : [],
            changed: !!(res && Array.isArray(res.changed) && res.changed.length > 0)
        };
    }

    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }



    function logText(world, key, params) {
        ST.player.log(world, text(key, params));
    }

    // ---- creation -----------------------------------------------------------------------------

    function pirateFoe(world, gal, st, startOwner) {
        const s0 = world.loc.s;
        let best = null;
        for (let t = 0; t < gal.systems.length; t++) {
            if (t === s0) continue;
            const key = ST.diplomacy.ownerKey(world.seed, st, t);
            if (!key || key === startOwner) continue;
            const d = ST.routes.distance(gal, s0, t);
            if (!best || d < best.d) best = { d: d, key: key };
        }
        if (best) return best.key;
        for (let i = 0; i < gal.factions.length; i++) if (gal.factions[i].key !== startOwner) return gal.factions[i].key;
        return null;
    }

    function startReputation(world, dock) {
        const gal = galaxyOf(world);
        const st = world.diplo[world.loc.g];
        const owner = ST.diplomacy.ownerKey(world.seed, st, world.loc.s);
        const p = world.player;
        const table = has(K.START_REP, p.scenario) ? K.START_REP[p.scenario] : K.START_REP.trader;
        const set = function (key, v) { if (key) p.rep[key] = v; };
        gal.factions.forEach(function (f) { if (table.majors && f.key !== owner) set(f.key, table.majors); });
        if (owner && table.owner !== undefined) set(owner, table.owner);
        if (p.scenario === 'pirate') {
            const home = dock.clan || gal.clans[0].key;
            gal.clans.forEach(function (c) { set(c.key, c.key === home ? table.home : table.clans); });
            const foe = pirateFoe(world, gal, st, owner);
            if (foe) {
                set(foe, table.foe);
                p.legal[foe] = { fine: 0, bounty: K.PIRATE_BOUNTY, crimes: 1, last: world.day };
            }
        } else if (table.clans !== undefined) {
            gal.clans.forEach(function (c) { set(c.key, table.clans); });
        }
    }

    function create(opts) {
        const o = opts || {};
        if (typeof o.seed !== 'string' || o.seed.length < 1 || o.seed.length > K.SEED_MAX) {
            throw new TypeError('startrader: seed must be a string of 1..' + K.SEED_MAX + ' characters');
        }
        const seed = o.seed;
        const scenario = ST.player.isScenario(o.scenario) ? o.scenario : 'trader';
        const difficulty = DIFFICULTIES.indexOf(o.difficulty) >= 0 ? o.difficulty : 'normal';
        const dockId = ST.galaxy.startDock(seed, scenario);
        const loc = ST.galaxy.parseId(dockId);
        const dock = ST.galaxy.dock(seed, dockId);
        const day = K.START_DAY;
        const world = {
            v: ST.VERSION, seed: seed, day: day,
            player: ST.player.create({ name: ST.player.cleanName(o.name), scenario: scenario, shipName: o.shipName, seed: seed }),
            loc: { g: loc.g, s: loc.s, dock: dockId, pos: null },
            diplo: {}, markets: {}, merchants: {}, known: {},
            missions: { active: [], boards: {}, done: 0, taken: {} },
            events: [], news: [], log: [],
            flags: { newsSeq: 0, lastDock: dockId, startDay: day, guide: 1, assist: 1 },
            settings: { difficulty: difficulty }, course: null
        };
        world.player.crew = [];
        diplo(world, loc.g);
        world.flags['diploSeen.' + loc.g] = day;
        world.known[loc.g] = { visited: [loc.s], prices: {} };
        startReputation(world, dock);
        ST.economy.remember(world, dock);
        ST.events.roll(world, day, day);
        logText(world, 'startrader.log.start.' + scenario, {});
        return world;
    }

    // ---- the clock (rule 2) -------------------------------------------------------------------

    function advance(world, daysArg) {
        const days = ST.util.clamp(Number(daysArg) || 0, 0, K.ADVANCE_MAX);
        const from = world.day;
        world.day = from + days;
        const p = world.player;
        let news = 0;
        const st = diplo(world);
        const items = st ? ST.diplomacy.advance(world.seed, st, world.day) : [];
        news += ST.events.onDiplomacy(world, items);
        news += ST.events.roll(world, from, world.day).length;
        ST.economy.advance(world, from, world.day);
        if (ST.law && typeof ST.law.decay === 'function') ST.law.decay(world, days);
        if (ST.missions && typeof ST.missions.tick === 'function') ST.missions.tick(world);
        const whole = Math.floor(world.day) - Math.floor(from);
        if (p.debt <= 0) {
            if (world.flags.interestCarry) world.flags.interestCarry = 0;
        } else if (whole > 0) {
            const grown = p.debt * Math.pow(1 + ST.player.loanRate(world) / 100, whole) - p.debt + (Number(world.flags.interestCarry) || 0);
            const add = Math.floor(grown + 1e-9);
            p.debt = Math.min(ST.player.K.DEBT_CAP, p.debt + add);
            const left = p.debt >= ST.player.K.DEBT_CAP ? 0 : ST.util.round(Math.max(0, grown - add), 4);
            if (left !== 0 || world.flags.interestCarry) world.flags.interestCarry = left;
        }
        if (whole > 0 && ST.crew) ST.crew.payday(world, whole);
        const k = Math.floor(world.day / K.REP_DRIFT_DAYS) - Math.floor(from / K.REP_DRIFT_DAYS);
        if (k > 0) {
            Object.keys(p.rep).forEach(function (key) {
                if (p.rep[key] < K.REP_FLOOR) p.rep[key] = Math.min(K.REP_FLOOR, p.rep[key] + k);
            });
        }
        world.news = world.news.filter(function (n) { return n.day >= world.day - K.NEWS_DAYS; }).slice(0, K.NEWS_CAP);
        p.stats.days = Math.max(0, Math.floor(world.day - (world.flags.startDay || 0)));
        return { news: news, wholeDays: whole };
    }

    // ---- flows --------------------------------------------------------------------------------

    function launch(world) {
        if (!world.loc.dock) return { ok: false, reason: 'not_docked', from: null };
        const from = world.loc.dock;
        world.flags.launchFrom = from;
        world.flags.lastDock = from;
        world.loc.dock = null;
        world.loc.pos = null;
        notify(world, { type: 'launched', dockId: from });
        const dock = ST.galaxy.dock(world.seed, from);
        logText(world, 'startrader.log.launched', { dock: dock ? dock.name : '' });
        return { ok: true, reason: null, from: from };
    }

    // Copies what the flight changed on the player's ship (hull points, ammunition) into the world.
    function syncShip(world, sim) {
        if (!sim || !ST.sim || typeof ST.sim.player !== 'function') return;
        const ent = ST.sim.player(sim);
        if (!ent) return;
        const ship = world.player.ship;
        const stats = ST.ships.stats(ship);
        if (typeof ent.hp === 'number' && Number.isFinite(ent.hp)) ship.hp = ST.util.clamp(Math.round(ent.hp), 1, stats.hp);
        const sums = {};
        (ent.mounts || []).forEach(function (m) {
            if (m && stats.ammoCap[m.item] > 0 && typeof m.ammo === 'number') sums[m.item] = (sums[m.item] || 0) + m.ammo;
        });
        Object.keys(sums).forEach(function (id) { ship.ammo[id] = ST.util.clamp(Math.floor(sums[id]), 0, stats.ammoCap[id]); });
    }

    function simEnded(sim, kind, key, value) {
        if (sim === null || sim === undefined) return true;
        return !!sim.end && sim.end.kind === kind && (key === null || sim.end[key] === value);
    }

    function land(world, sim, dockId) {
        if (world.loc.dock) return { ok: false, reason: 'docked', dock: world.loc.dock };
        if (!simEnded(sim, 'dock', 'dockId', dockId)) return { ok: false, reason: 'not_ready', dock: dockId };
        const dock = ST.galaxy.dock(world.seed, dockId);
        const here = ST.galaxy.parseId(dockId);
        if (!dock || !here || here.g !== world.loc.g || here.s !== world.loc.s) return { ok: false, reason: 'invalid', dock: dockId };
        if (ST.law && typeof ST.law.canDock === 'function') {
            const chk = ST.law.canDock(world, dockId);
            if (chk && !chk.ok) return { ok: false, reason: 'refused', dock: dockId, deny: chk.reason || null };
        }
        syncShip(world, sim);
        world.loc.dock = dockId;
        if (world.course && world.course.target === dockId) ST.course.clear(world);
        world.loc.pos = null;
        world.flags.lastDock = dockId;
        if (dockId !== ST.galaxy.startDock(world.seed, world.player.scenario)) world.flags.landedElsewhere = 1;
        const m = world.merchants[dockId];
        if (m) m.haggled = {};
        ST.economy.remember(world, dock);
        const news = notify(world, { type: 'docked', dockId: dockId });
        logText(world, 'startrader.log.docked', { dock: dock.name });
        return { ok: true, reason: null, dock: dockId, msgs: ST.crew ? news.msgs.concat(ST.crew.onLand(world)) : news.msgs, changed: news.changed };
    }

    function ensureKnown(world, g) {
        if (!world.known[g]) world.known[g] = { visited: [], prices: {} };
        return world.known[g];
    }

    function enter(world) {
        const known = ensureKnown(world, world.loc.g);
        const first = known.visited.indexOf(world.loc.s) < 0;
        if (first) known.visited.push(world.loc.s);
        const sys = systemOf(world);
        if (ST.ships.stats(world.player.ship).trade > 0) {
            ST.galaxy.dockables(sys).forEach(function (d) { ST.economy.remember(world, d); });
        }
        const news = notify(world, { type: 'arrived', systemId: sys.id, firstVisit: first });
        logText(world, 'startrader.log.arrived', { system: sys.name });
        return { systemId: sys.id, firstVisit: first, msgs: news.msgs, changed: news.changed };
    }

    function jump(world, sim, toS, opts) {
        if (!simEnded(sim, 'jump', 'toS', toS)) return { ok: false, reason: 'not_ready' };
        if (world.loc.dock) return { ok: false, reason: 'docked' };
        const gal = galaxyOf(world);
        const ship = world.player.ship;
        const stats = ST.ships.stats(ship);
        if (!Number.isInteger(toS) || toS < 0 || toS >= gal.systems.length) return { ok: false, reason: 'range' };
        const check = ST.routes.check(gal, world.loc.s, toS, stats, ship.fuel);
        const strained = !check.ok && check.reason === 'fuel' && check.lane && !!((opts && opts.strain) || (sim && sim.end && sim.end.strain === true));
        if (!check.ok && !strained) return { ok: false, reason: check.reason || 'range' };
        syncShip(world, sim);
        let damage = 0;
        const burned = strained ? ship.fuel : check.fuel;
        if (strained) {
            damage = Math.ceil(K.STRAIN_DMG * stats.hp * (1 - ship.fuel / check.fuel));
            ship.hp = Math.max(1, ship.hp - damage);
            ship.fuel = 0;
        } else {
            ship.fuel = Math.max(0, ST.util.round(ship.fuel - check.fuel, 3));
        }
        const days = ST.routes.jumpDays(check.distance) * (strained ? K.STRAIN_DAYS : 1);
        advance(world, days);
        const sysTo = ST.galaxy.system(world.seed, world.loc.g, toS);
        world.flags.arriveFrom = world.loc.s;
        world.loc.s = toS;
        world.loc.pos = null;
        world.player.stats.jumps += 1;
        world.player.stats.distance += Math.round(check.distance);
        logText(world, strained ? 'startrader.log.strain' : 'startrader.log.jumped', { system: sysTo.name, days: { days: ST.util.round(days, 1) } });
        ST.events.roll(world, world.day, world.day);
        const arrived = enter(world);
        return { ok: true, reason: null, days: days, fuel: burned, distance: check.distance, strained: strained, damage: damage, msgs: arrived.msgs, changed: arrived.changed };
    }

    function seenOf(world, g) {
        const v = world.flags['diploSeen.' + g];
        return typeof v === 'number' ? v : -1;
    }

    function evictDiplo(world, keep) {
        const keys = Object.keys(world.diplo).filter(function (k) { return Number(k) !== keep; });
        while (keys.length + 1 > K.DIPLO_KEEP) {
            keys.sort(function (a, b) { return seenOf(world, a) - seenOf(world, b) || Number(a) - Number(b); });
            delete world.diplo[keys.shift()];
        }
    }

    function gateJump(world, sim) {
        if (!simEnded(sim, 'gate', null)) return { ok: false, reason: 'not_ready' };
        if (world.loc.dock) return { ok: false, reason: 'docked' };
        const gal = galaxyOf(world);
        const gate = ST.routes.gateOf(gal, world.loc.s);
        if (!gate) return { ok: false, reason: 'no_gate' };
        const p = world.player;
        const fee = p.passes.gate ? 0 : ST.routes.gateFee(world.seed, world.loc.g, gate.toG);
        if (fee > p.credits) return { ok: false, reason: 'no_credits', fee: fee };
        syncShip(world, sim);
        if (fee > 0) ST.player.addCredits(world, -fee, 'gate');
        advance(world, 1);
        world.loc = { g: gate.toG, s: gate.toS, dock: null, pos: null };
        world.flags.arriveFrom = 'gate';
        diplo(world, gate.toG);
        world.flags['diploSeen.' + gate.toG] = world.day;
        evictDiplo(world, gate.toG);
        ensureKnown(world, gate.toG);
        p.stats.jumps += 1;
        logText(world, 'startrader.log.gate', { system: systemOf(world).name });
        ST.events.roll(world, world.day, world.day);
        const arrived = enter(world);
        return { ok: true, reason: null, fee: fee, toG: gate.toG, toS: gate.toS, msgs: arrived.msgs, changed: arrived.changed };
    }

    // ---- death (rule 8) -----------------------------------------------------------------------

    function lastDockOf(world) {
        const id = world.flags.lastDock || world.loc.dock;
        if (id && ST.galaxy.dock(world.seed, id)) return id;
        return ST.galaxy.startDock(world.seed, world.player.scenario);
    }

    function moveTo(world, dockId) {
        const p = ST.galaxy.parseId(dockId);
        world.loc = { g: p.g, s: p.s, dock: dockId, pos: null };
        world.flags.lastDock = dockId;
        ensureKnown(world, p.g);
        diplo(world, p.g);
        world.flags['diploSeen.' + p.g] = world.day;
        evictDiplo(world, p.g);
    }

    function death(world, sim) {
        syncShip(world, sim);
        const p = world.player;
        const stats = ST.ships.stats(p.ship);
        const difficulty = world.settings.difficulty;
        let lost = 0;
        Object.keys(p.cargo).forEach(function (cid) { lost += p.cargo[cid].qty || 0; });
        p.cargo = {};
        let outcome;
        let fee = 0;
        let dock = null;
        if (difficulty === 'easy') {
            outcome = 'rescued';
            dock = lastDockOf(world);
            fee = Math.min(p.credits, Math.round(0.1 * ST.ships.value(p.ship)));
            p.credits -= fee;
            p.ship.hp = stats.hp;
            p.ship.fuel = stats.fuel;
            moveTo(world, dock);
            advance(world, 1);
        } else if (stats.escape > 0) {
            outcome = 'pod';
            // a policy in force returns the same hull with its fittings; without one the pod brings a sparrow
            if (p.insurance >= world.day) p.ship = ST.ships.create(p.ship.hull, { fit: p.ship.fit, livery: p.ship.livery, name: p.ship.name });
            else p.ship = ST.ships.create('sparrow', { fit: 'default', name: p.ship.name });
            if (ST.crew) ST.crew.apply(world);
            p.insurance = 0;
            dock = lastDockOf(world);
            moveTo(world, dock);
            // the pod's hull may fly less far than the lost one: replan or drop the course (course.js is optional)
            if (typeof ST.course === 'object' && ST.course !== null && typeof ST.course.step === 'function') ST.course.step(world);
            advance(world, 2);
        } else {
            outcome = difficulty === 'hard' ? 'gameover' : 'dead';
            world.flags.dead = true;
        }
        logText(world, 'startrader.log.death.' + outcome, {});
        const news = notify(world, { type: 'death', outcome: outcome });
        return { outcome: outcome, dock: dock, lostCargo: lost, fee: fee, msgs: news.msgs, changed: news.changed };
    }

    // ---- summary ------------------------------------------------------------------------------

    function summary(world) {
        const p = world.player;
        const ranks = ST.player.ranks(world);
        const dock = dockOf(world);
        const sys = systemOf(world);
        let systems = 0;
        Object.keys(world.known).forEach(function (g) { systems += world.known[g].visited.length; });
        return {
            name: p.name, scenario: p.scenario, difficulty: world.settings.difficulty, day: world.day, days: p.stats.days,
            credits: p.credits, debt: p.debt, netWorth: ST.player.netWorth(world), hull: p.ship.hull, shipName: p.ship.name,
            systemName: sys ? sys.name : '', dockName: dock ? dock.name : null, systems: systems,
            galaxies: Object.keys(world.known).length, trade: ranks.trade, combat: ranks.combat,
            tradeRank: ranks.trade.index, combatRank: ranks.combat.index, notoriety: ranks.notoriety,
            insurance: { until: p.insurance, value: p.insurance >= world.day ? ST.hulls.listPrice(p.ship.hull) : 0 },
            stats: ST.util.deepCopy(p.stats), victory: typeof world.flags.victory === 'number' ? world.flags.victory : null
        };
    }

    ST.world = {
        K: K,
        create: create,
        galaxy: galaxyOf,
        system: systemOf,
        dock: dockOf,
        diplo: diplo,
        advance: advance,
        launch: launch,
        land: land,
        jump: jump,
        gateJump: gateJump,
        enter: enter,
        death: death,
        summary: summary
    };
})(typeof window !== 'undefined' ? window : globalThis);
